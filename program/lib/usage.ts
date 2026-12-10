import type { Row, State } from './model';

// "By attendance" view of tuition: what the days a child actually came cost, against what the parents paid.
// A month is counted as 25 school days: the daily price of a monthly tariff is (tariff - discount) / 25,
// and a month never costs more than the tariff itself (26 days or more = the tariff from the card).
// A daily tariff costs its own price per day. Only regular visits count ("Присутствует"; trial days are free).
// This is a view for the owner: it does not change the charges and payments of the ledger.
export const BILLING_DAYS = 25;
const counted = (status: string) => status === 'Присутствует';
const tuitionPayment = (line: Row) => !line.void && (line.category === undefined || line.category === '' || line.category === 'Обучение');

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
};

export function childUsage(s: State, child: Row, month: string): ChildUsage {
  const daily = child.plan === 'За день';
  const tariff = Math.max(0, (Number(child.fee) || 0) - (Number(child.discount) || 0));
  const rate = daily ? tariff : tariff / BILLING_DAYS;
  const last = month + '-31';
  const from = String(child.start || '');
  const byMonth = new Map<string, Set<string>>();
  for (const mark of s.attendance) {
    if (mark.childId !== child.id || !counted(mark.status) || mark.date > last || (from && mark.date < from)) continue;
    const key = mark.date.slice(0, 7);
    (byMonth.get(key) ?? byMonth.set(key, new Set()).get(key)!).add(mark.date);
  }
  const costOf = (days: number) => Math.round(daily ? days * rate : Math.min(days, BILLING_DAYS) * rate);
  let cost = 0;
  for (const days of byMonth.values()) cost += costOf(days.size);
  const monthDays = byMonth.get(month)?.size ?? 0;
  let paid = 0, monthPaid = 0;
  for (const line of s.ledger) {
    if (line.childId !== child.id || line.date > last || !tuitionPayment(line)) continue;
    const sign = line.type === 'payment' ? 1 : line.type === 'refund' ? -1 : 0;
    if (!sign) continue;
    paid += sign * line.amount;
    if (line.date.startsWith(month)) monthPaid += sign * line.amount;
  }
  const left = paid - cost;
  return {
    child, daily, rate, monthDays, monthCost: costOf(monthDays), monthPaid, paid, cost, left,
    paidDays: rate > 0 ? Math.floor(Math.max(0, paid) / rate + 1e-9) : 0,
    leftDays: rate > 0 && left > 0 ? Math.floor(left / rate + 1e-9) : 0,
  };
}

// Children worth a line: those who attend, and anyone with visits or payments up to the end of the month.
export function usageRows(s: State, month: string) {
  return s.children
    .filter(child => child.status === 'Посещает' || s.attendance.some(a => a.childId === child.id && a.date <= month + '-31') ||
      s.ledger.some(l => l.childId === child.id && l.type === 'payment' && l.date <= month + '-31'))
    .map(child => childUsage(s, child, month));
}

export function usageTotals(rows: ChildUsage[]) {
  return {
    left: rows.reduce((sum, row) => sum + Math.max(0, row.left), 0),
    debt: rows.reduce((sum, row) => sum + Math.max(0, -row.left), 0),
    withMoney: rows.filter(row => row.left > 0).length,
    inDebt: rows.filter(row => row.left < 0).length,
    monthCost: rows.reduce((sum, row) => sum + row.monthCost, 0),
    monthDays: rows.reduce((sum, row) => sum + row.monthDays, 0),
  };
}
