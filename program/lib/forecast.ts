// Revenue analysis and forecast for the owner: money received month by month against what was charged, this month so far
// against the same days of last month, what this month can still bring, and what next month may bring.
// Every forecast is built from the kindergarten's own numbers and says how: no guessing outside the data.
import {balance, billingDays, billsByDays, type Row, type State} from './model.ts';
import {childUsage, lastDayOf} from './usage.ts';

const OPENING = 'Начальный остаток';
const pad = (n: number) => String(n).padStart(2, '0');
export const prevMonth = (m: string) => { const [y, mo] = m.split('-').map(Number); return mo === 1 ? (y - 1) + '-12' : y + '-' + pad(mo - 1); };
export const nextMonth = (m: string) => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? (y + 1) + '-01' : y + '-' + pad(mo + 1); };
// the month a charge belongs to: its tuition key (2026-12:child) or its date
const chargeMonth = (l: Row) => typeof l.key === 'string' && /^\d{4}-\d{2}:/.test(l.key) ? l.key.slice(0, 7) : String(l.date).slice(0, 7);
const received = (l: Row) => l.void ? 0 : l.type === 'payment' ? l.amount : l.type === 'refund' ? -l.amount : 0;
const charged = (l: Row) => l.void || l.category === OPENING || !l.childId ? 0 : l.type === 'charge' ? l.amount : l.type === 'credit' ? -l.amount : 0;
export const percent = (now: number, before: number) => before > 0 ? Math.round((now - before) / before * 1000) / 10 : null;

export type MonthStat = {month: string; charged: number; received: number; change: number | null; collected: number | null; current: boolean};
export function monthlyRevenue(s: State, today: string, count = 12): MonthStat[] {
  const now = today.slice(0, 7), byCharge = new Map<string, number>(), byCash = new Map<string, number>();
  let first = now;
  for (const l of s.ledger) {
    const c = charged(l), r = received(l);
    if (c) { const m = chargeMonth(l); byCharge.set(m, (byCharge.get(m) ?? 0) + c); if (m < first) first = m; }
    if (r && String(l.date) <= today) { const m = String(l.date).slice(0, 7); byCash.set(m, (byCash.get(m) ?? 0) + r); if (m < first) first = m; }
  }
  const months: string[] = [];
  for (let m = first; m <= now; m = nextMonth(m)) months.push(m);
  const shown = months.slice(-count);
  return shown.map((month, i) => {
    const r = byCash.get(month) ?? 0, c = byCharge.get(month) ?? 0;
    const before = i > 0 ? byCash.get(shown[i - 1]) ?? 0 : byCash.get(prevMonth(month)) ?? 0;
    return {month, charged: c, received: r, change: month === now ? null : percent(r, before), collected: c > 0 ? Math.round(r / c * 1000) / 10 : null, current: month === now};
  });
}

// This month up to today against last month up to the same day, and both months day by day (running totals).
export function monthToDate(s: State, today: string) {
  const month = today.slice(0, 7), last = prevMonth(month), day = Number(today.slice(8));
  const lastEnd = lastDayOf(last), sameDay = last + '-' + pad(Math.min(day, Number(lastEnd.slice(8))));
  const sum = (from: string, to: string) => s.ledger.reduce((v, l) => v + (String(l.date) >= from && String(l.date) <= to ? received(l) : 0), 0);
  const now = sum(month + '-01', today), before = sum(last + '-01', sameDay);
  const days = Number(lastDayOf(month).slice(8)), lastDays = Number(lastEnd.slice(8));
  const running = (m: string, n: number, upTo: number) => {
    const out: (number | null)[] = []; let v = 0;
    for (let d = 1; d <= n; d++) { v += s.ledger.reduce((a, l) => a + (l.date === m + '-' + pad(d) ? received(l) : 0), 0); out.push(d <= upTo ? v : null); }
    return out;
  };
  return {month, last, day, now, before, change: percent(now, before), lastWhole: sum(last + '-01', lastEnd), thisDays: running(month, days, day), lastDaysRun: running(last, lastDays, lastDays)};
}

export type Forecast = {
  rate: number; rateMonths: number;         // share of charges paid in the last complete months (1 when there is no history)
  share: number; shareMonths: number;       // share of the month's days children came (by-days billing)
  thisReceived: number; thisDebts: number; thisPossible: number; thisLikely: number; thisChange: number | null;
  thisDue: number; oldDebts: number; come: number;   // this month's days still to pay (as usual), debts from before, share of days come
  advances: number; nextCharges: number; nextPossible: number; nextLikely: number; nextChange: number | null;
  children: number; trend: number | null;   // average monthly change of the last (up to) three complete months
};

// a forecast is a guess: shown to the thousand
const thousand = (v: number) => Math.round(v / 1000) * 1000;

export function revenueForecast(s: State, today: string): Forecast {
  const month = today.slice(0, 7), stats = monthlyRevenue(s, today, 13);
  const complete = stats.filter(m => !m.current && m.charged > 0).slice(-3);
  const sumC = complete.reduce((v, m) => v + m.charged, 0), sumR = complete.reduce((v, m) => v + m.received, 0);
  const rate = sumC > 0 ? Math.max(0, Math.min(1, sumR / sumC)) : 1;
  const per = billingDays(s), byDays = billsByDays(s);
  const attending = s.children.filter(c => c.status === 'Посещает');

  // how much of a month children really come (by-days billing makes a month cost only the days come)
  const shares: number[] = [];
  for (const m of stats.filter(x => !x.current).slice(-3).map(x => x.month)) {
    for (const c of attending) {
      if (!c.start || c.start > m + '-01') continue;
      const days = new Set(s.attendance.filter(a => a.childId === c.id && a.status === 'Присутствует' && String(a.date).startsWith(m)).map(a => a.date)).size;
      shares.push(Math.min(days, per) / per);
    }
  }
  const share = shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : 1;

  // of the days a child was marked, the share he came (the last complete months; 1 with no history)
  const lastMonths = stats.filter(x => !x.current).slice(-3).map(x => x.month);
  const ids = new Set(attending.map(c => c.id));
  const marks = s.attendance.filter(a => ids.has(a.childId) && lastMonths.includes(String(a.date).slice(0, 7)) && a.status !== 'Не отмечен');
  const come = marks.length ? marks.filter(a => a.status === 'Присутствует').length / marks.length : 1;
  // does the garden work on Saturdays? (two or more Saturdays marked in those months; with no history it is assumed)
  const saturdays = new Set(s.attendance.filter(a => lastMonths.includes(String(a.date).slice(0, 7)) && new Date(a.date + 'T12:00:00Z').getUTCDay() === 6).map(a => a.date));
  const week = !marks.length || saturdays.size >= 2 ? 6 : 5;

  // this month: what came in, what this month's days still cost (school days left × the usual share of coming),
  // and the debts from before the month (counted apart: they are not expected to come in by themselves)
  let debts = 0, advances = 0, oldDebts = 0, monthDue = 0;
  for (const c of attending) {
    const opening = s.ledger.reduce((v, l) => v + (l.childId === c.id && !l.void && l.category === OPENING ? (l.type === 'charge' ? l.amount : l.type === 'credit' ? -l.amount : 0) : 0), 0);
    if (byDays || c.plan === 'За день') {
      const u = childUsage(s, c, month, {today, week});
      const expected = u.monthCost + (u.endMonthCost - u.monthCost) * come;
      const before = u.left + u.monthCost - u.monthPaid - opening;     // paid minus cost before this month (− = debt)
      const left = before + u.monthPaid - expected;                    // at the end of the month, as children usually come
      debts += Math.max(0, -u.endLeft + opening);                      // all of it, if every day is come and everything is paid
      oldDebts += Math.max(0, -before);
      monthDue += Math.max(0, expected - u.monthPaid - Math.max(0, before));
      if (left > 0) advances += left;
    } else {
      const hasCharge = s.ledger.some(l => l.childId === c.id && !l.void && l.type === 'charge' && chargeMonth(l) === month && l.category !== OPENING);
      const owed = balance(s, c.id) + (hasCharge || (c.start && c.start > lastDayOf(month)) ? 0 : Math.max(0, (Number(c.fee) || 0) - (Number(c.discount) || 0)));
      if (owed > 0) { debts += owed; monthDue += owed; } else advances += -owed;
    }
  }
  const thisReceived = stats.find(m => m.current)?.received ?? 0;
  const thisPossible = thisReceived + debts, thisLikely = thousand(thisReceived + monthDue * rate);
  const lastMonth = stats.find(m => m.month === prevMonth(month))?.received ?? 0;

  // next month: the tariffs of the children who attend, by the usual share of days, less the advances they carry
  let nextCharges = 0;
  for (const c of attending) {
    const tariff = Math.max(0, (Number(c.fee) || 0) - (Number(c.discount) || 0));
    nextCharges += c.plan === 'За день' ? tariff * per * share : byDays ? tariff * share : tariff;
  }
  nextCharges = thousand(nextCharges);
  const nextPossible = thousand(Math.max(0, nextCharges - advances)), nextLikely = thousand(nextPossible * rate);
  const changes = stats.filter(m => !m.current && m.change !== null).slice(-3).map(m => m.change as number);
  return {
    rate, rateMonths: complete.length, share, shareMonths: shares.length ? Math.min(3, stats.filter(x => !x.current).length) : 0,
    thisReceived, thisDebts: Math.round(debts), thisDue: thousand(monthDue), oldDebts: Math.round(oldDebts), come, thisPossible: Math.round(thisPossible), thisLikely, thisChange: percent(thisLikely, lastMonth),
    advances: Math.round(advances), nextCharges, nextPossible, nextLikely, nextChange: percent(nextLikely, thisLikely),
    children: attending.length, trend: changes.length ? Math.round(changes.reduce((a, b) => a + b, 0) / changes.length * 10) / 10 : null,
  };
}
