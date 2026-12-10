import type { Row, State } from './model';

// "By attendance" view of tuition: what the days a child actually came cost, against what the parents paid.
// A month is counted as 25 school days: the daily price of a monthly tariff is (tariff - discount) / 25,
// and a month never costs more than the tariff itself (26 days or more = the tariff from the card).
// A daily tariff costs its own price per day. Only regular visits count ("Присутствует"; trial days are free).
// This is a view for the owner: it does not change the charges and payments of the ledger.
export { BILLING_DAYS } from './model.ts';
import { billingDays } from './model.ts';
export { billingDays } from './model.ts';
const counted = (status: string) => status === 'Присутствует';
const tuitionPayment = (line: Row) => !line.void && (line.category === undefined || line.category === '' || line.category === 'Обучение');

// Forecast: the child keeps coming on every school day left in the month (5- or 6-day week) without paying more.
export type Forecast = { today: string; week: 5 | 6 };

export type ChildUsage = {
  child: Row;
  daily: boolean;        // the tariff is per day
  rate: number;          // price of one day
  monthDays: number;     // days came in the chosen month
  monthCost: number;     // what those days cost (capped by the tariff for a monthly tariff)
  monthPaid: number;     // tuition paid in the chosen month
  paid: number;          // tuition paid up to the end of the chosen month (payments - refunds)
  cost: number;          // what all days came up to the end of the chosen month cost
  left: number;          // paid - cost: > 0 money left, < 0 debt
  paidDays: number;      // how many days the payments cover
  leftDays: number;      // how many more days the money left covers
  aheadDays: number;     // forecast: school days still to come in the month
  endMonthDays: number;  // forecast: days in the month if the child comes on all of them
  endMonthCost: number;  // forecast: what the month will cost then
  endLeft: number;       // forecast: money left (> 0) or debt (< 0) at the end of the month without new payments
};

const pad = (n: number) => String(n).padStart(2, '0');
export function lastDayOf(month: string) {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
}
// School days of the month from `from` on (Sunday never; Saturday only for a 6-day week).
export function schoolDays(month: string, from: string, week: 5 | 6) {
  const out: string[] = [], last = lastDayOf(month);
  for (let d = 1; d <= Number(last.slice(8)); d++) {
    const iso = `${month}-${pad(d)}`;
    if (iso < from) continue;
    const day = new Date(iso + 'T12:00:00Z').getUTCDay();
    if (day === 0 || (day === 6 && week === 5)) continue;
    out.push(iso);
  }
  return out;
}

export function childUsage(s: State, child: Row, month: string, forecast?: Forecast): ChildUsage {
  const daily = child.plan === 'За день';
  const tariff = Math.max(0, (Number(child.fee) || 0) - (Number(child.discount) || 0));
  const per = billingDays(s);
  const rate = daily ? tariff : tariff / per;
  const last = lastDayOf(month);
  const from = String(child.start || '');
  const byMonth = new Map<string, Set<string>>();
  for (const mark of s.attendance) {
    if (mark.childId !== child.id || !counted(mark.status) || mark.date > last || (from && mark.date < from)) continue;
    const key = mark.date.slice(0, 7);
    (byMonth.get(key) ?? byMonth.set(key, new Set()).get(key)!).add(mark.date);
  }
  // a discount for one month only lowers that month (by days: its daily price)
  const monthOff = (m: string) => Number(s.tuition?.[m + ':' + child.id]?.monthDiscount) || 0;
  const costOf = (days: number, m: string) => {
    const off = monthOff(m);
    return Math.max(0, Math.round(daily ? days * rate - off : Math.min(days, per) * Math.max(0, tariff - off) / per));
  };
  let cost = 0;
  for (const [m, days] of byMonth) cost += costOf(days.size, m);
  const monthDays = byMonth.get(month)?.size ?? 0;
  let paid = 0, monthPaid = 0;
  for (const line of s.ledger) {
    if (line.childId !== child.id || line.date > last || !tuitionPayment(line)) continue;
    const sign = line.type === 'payment' ? 1 : line.type === 'refund' ? -1 : 0;
    if (!sign) continue;
    paid += sign * line.amount;
    if (line.date.startsWith(month)) monthPaid += sign * line.amount;
  }
  const left = paid - cost, monthCost = costOf(monthDays, month);

  // Days still to come: school days from today (or the start date) to the end of the month that have no mark yet.
  let aheadDays = 0;
  if (forecast && child.status === 'Посещает' && last >= forecast.today) {
    const marked = new Set(s.attendance.filter(a => a.childId === child.id && a.date.startsWith(month)).map(a => a.date));
    const begin = [forecast.today, from, month + '-01'].sort().at(-1)!;
    aheadDays = schoolDays(month, begin, forecast.week).filter(day => !marked.has(day)).length;
  }
  const endMonthDays = monthDays + aheadDays, endMonthCost = costOf(endMonthDays, month);
  return {
    child, daily, rate, monthDays, monthCost, monthPaid, paid, cost, left,
    paidDays: rate > 0 ? Math.floor(Math.max(0, paid) / rate + 1e-9) : 0,
    leftDays: rate > 0 && left > 0 ? Math.floor(left / rate + 1e-9) : 0,
    aheadDays, endMonthDays, endMonthCost, endLeft: left - (endMonthCost - monthCost),
  };
}

// Children worth a line: those who attend, and anyone with visits or payments up to the end of the month.
export function usageRows(s: State, month: string, forecast?: Forecast) {
  const last = lastDayOf(month);
  return s.children
    .filter(child => child.status === 'Посещает' || s.attendance.some(a => a.childId === child.id && a.date <= last) ||
      s.ledger.some(l => l.childId === child.id && l.type === 'payment' && l.date <= last))
    .map(child => childUsage(s, child, month, forecast));
}

export const usageFilters = ['all', 'paidMonth', 'unpaidMonth', 'debt', 'endDebt', 'money'] as const;
export type UsageFilter = (typeof usageFilters)[number];
export function filterUsage(rows: ChildUsage[], filter: UsageFilter) {
  switch (filter) {
    case 'paidMonth': return rows.filter(r => r.monthPaid > 0);
    case 'unpaidMonth': return rows.filter(r => r.monthPaid <= 0);
    case 'debt': return rows.filter(r => r.left < 0);
    case 'endDebt': return rows.filter(r => r.endLeft < 0);
    case 'money': return rows.filter(r => r.left > 0);
    default: return rows;
  }
}

export function usageTotals(rows: ChildUsage[]) {
  return {
    left: rows.reduce((sum, row) => sum + Math.max(0, row.left), 0),
    debt: rows.reduce((sum, row) => sum + Math.max(0, -row.left), 0),
    withMoney: rows.filter(row => row.left > 0).length,
    inDebt: rows.filter(row => row.left < 0).length,
    monthCost: rows.reduce((sum, row) => sum + row.monthCost, 0),
    monthDays: rows.reduce((sum, row) => sum + row.monthDays, 0),
    endDebt: rows.reduce((sum, row) => sum + Math.max(0, -row.endLeft), 0),
    endLeft: rows.reduce((sum, row) => sum + Math.max(0, row.endLeft), 0),
    endInDebt: rows.filter(row => row.endLeft < 0).length,
  };
}
