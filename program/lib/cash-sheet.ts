// The cash desk's numbers for any period: money in and out (by day and by payment method), and the children's sheet
// in the shape of the kindergarten's own Excel file — per group: price of a day, days came, the kindergarten fee,
// days not come, what is to be paid by attendance, what was paid by each payment method, and the debt or the overpayment.
import {paymentMethodKey, paymentStreams, usesPaymentMethod, billingDays, billsByDays, type Row, type State} from './model.ts';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
const at = (day: string) => new Date(day + 'T12:00:00Z');
export const addDays = (day: string, n: number) => { const d = at(day); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const lastDayOf = (month: string) => { const [y, m] = month.split('-').map(Number); return month + '-' + pad(new Date(Date.UTC(y, m, 0)).getUTCDate()); };
export const nextMonth = (month: string) => { const [y, m] = month.split('-').map(Number); return m === 12 ? (y + 1) + '-01' : y + '-' + pad(m + 1); };

// Period buttons of the cash desk; a week starts on Monday.
export function periods(today: string) {
  const weekday = (at(today).getUTCDay() + 6) % 7, monday = addDays(today, -weekday);
  const lastMonthEnd = addDays(today.slice(0, 8) + '01', -1);
  return {
    today: [today, today], yesterday: [addDays(today, -1), addDays(today, -1)],
    week: [monday, today], lastWeek: [addDays(monday, -7), addDays(monday, -1)],
    month: [today.slice(0, 8) + '01', today], lastMonth: [lastMonthEnd.slice(0, 8) + '01', lastMonthEnd],
  } as const;
}
export type PeriodName = keyof ReturnType<typeof periods>;

export function daysOf(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

// ---- money in and out ----
const IN = new Set(['payment']), OUT = new Set(['refund', 'expense', 'salarypay']);
export type FlowLine = Row & {dir: 'in' | 'out'; methodKey: string};
export function cashLines(s: State, from: string, to: string): FlowLine[] {
  return s.ledger.filter(l => !l.void && (IN.has(l.type) || OUT.has(l.type)) && l.date >= from && l.date <= to)
    .map(l => ({...l, dir: IN.has(l.type) ? 'in' as const : 'out' as const, methodKey: l.method ? paymentMethodKey(String(l.method)) : ''}));
}
// Payment methods as columns: the standard ones always, in their order, then any other found in the lines.
export function methodColumns(s: State, lines: Row[]): string[] {
  const keys = [...paymentStreams];
  for (const l of lines) { const k = l.methodKey ?? (l.method ? paymentMethodKey(String(l.method)) : ''); if (!keys.includes(k)) keys.push(k); }
  return keys;
}
export type Flow = {in: number; out: number; inBy: Record<string, number>; outBy: Record<string, number>};
const blankFlow = (): Flow => ({in: 0, out: 0, inBy: {}, outBy: {}});
function addTo(f: Flow, l: FlowLine) {
  if (l.dir === 'in') { f.in += l.amount; f.inBy[l.methodKey] = (f.inBy[l.methodKey] ?? 0) + l.amount; }
  else { f.out += l.amount; f.outBy[l.methodKey] = (f.outBy[l.methodKey] ?? 0) + l.amount; }
}
export function cashFlow(lines: FlowLine[]) {
  const total = blankFlow(), byDay = new Map<string, Flow>();
  for (const l of lines) { addTo(total, l); addTo(byDay.get(l.date) ?? byDay.set(l.date, blankFlow()).get(l.date)!, l); }
  return {total, days: [...byDay].sort((a, b) => a[0] < b[0] ? 1 : -1)};
}

// ---- the children's sheet ----
export type SheetRow = {
  child: Row; rate: number; planned: number; came: number; gross: number; missedDays: number; missedSum: number;
  discount: number; due: number; paidBy: Record<string, number>; paid: number;
  debt: number; over: number;            // for the period: due more than paid / paid more than due
  accountDebt: number; accountOver: number; // the child's whole account at the end of the period
};
export type SheetGroup = {id: string; name: string; rows: SheetRow[]; total: SheetRow};
const presentStatus = 'Присутствует';

// Monday to Saturday between two days (both included).
function workDays(from: string, to: string) {
  let n = 0;
  for (const d of daysOf(from, to)) if (at(d).getUTCDay() !== 0) n++;
  return n;
}

export function childSheetRow(s: State, child: Row, from: string, to: string): SheetRow {
  const per = billingDays(s), byDays = billsByDays(s), start = String(child.start || '');
  const present = new Set(s.attendance.filter(a => a.childId === child.id && a.status === presentStatus && a.date >= from && a.date <= to && (!start || a.date >= start)).map(a => String(a.date)));
  let planned = 0, came = 0, gross = 0, missedSum = 0, discount = 0, due = 0, rate = 0;
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = nextMonth(month)) {
    const first = month + '-01', last = lastDayOf(month);
    const partFrom = from > first ? from : first, partTo = to < last ? to : last;
    const period = s.tuition?.[month + ':' + child.id];
    const daily = (period?.plan ?? child.plan) === 'За день';
    const tariff = Math.max(0, Number(period?.rate ?? ((Number(child.fee) || 0) - (Number(child.discount) || 0))) || 0);
    const off = Math.min(Number(period?.monthDiscount) || 0, daily ? Infinity : tariff);
    const cameHere = [...present].filter(d => d >= partFrom && d <= partTo).length;
    const begin = start > partFrom ? start : partFrom;
    let plan = begin > partTo ? 0 : begin === first && partTo === last ? per : Math.min(per, workDays(begin, partTo));
    if (child.status !== 'Посещает') plan = 0;              // those who left or wait are expected nowhere
    plan = Math.min(per, Math.max(plan, cameHere));
    const counted = Math.min(cameHere, plan);
    if (daily) {
      rate = tariff;
      const g = cameHere * tariff, whole = partFrom === first && partTo === last;
      const d = Math.min(g, Math.round(whole ? off : off * (Number(partTo.slice(8)) - Number(partFrom.slice(8)) + 1) / Number(last.slice(8))));
      planned += cameHere; came += cameHere; gross += g; discount += d; due += g - d;
      continue;
    }
    rate = tariff / per;
    const g = Math.round(plan * tariff / per);
    const m = byDays ? Math.round((plan - counted) * tariff / per) : 0;
    const owed = byDays ? Math.round(counted * Math.max(0, tariff - off) / per) : Math.round(plan * Math.max(0, tariff - off) / per);
    planned += plan; came += cameHere; gross += g; missedSum += m; due += owed; discount += g - m - owed;
  }
  const paidBy: Record<string, number> = {};
  let paid = 0, account = 0;
  for (const l of s.ledger) {
    if (l.childId !== child.id || l.void) continue;
    if (l.date <= to) account += ['charge', 'refund'].includes(l.type) ? l.amount : ['payment', 'credit'].includes(l.type) ? -l.amount : 0;
    if (l.date < from || l.date > to || (l.type !== 'payment' && l.type !== 'refund')) continue;
    const k = l.method ? paymentMethodKey(String(l.method)) : '', v = l.type === 'payment' ? l.amount : -l.amount;
    paidBy[k] = (paidBy[k] ?? 0) + v; paid += v;
  }
  return {
    child, rate: Math.round(rate), planned, came, gross, missedDays: Math.max(0, planned - Math.min(came, planned)), missedSum, discount, due, paidBy, paid,
    debt: Math.max(0, due - paid), over: Math.max(0, paid - due), accountDebt: Math.max(0, account), accountOver: Math.max(0, -account),
  };
}

export function sumRows(rows: SheetRow[], child: Row): SheetRow {
  const t: SheetRow = {child, rate: 0, planned: 0, came: 0, gross: 0, missedDays: 0, missedSum: 0, discount: 0, due: 0, paidBy: {}, paid: 0, debt: 0, over: 0, accountDebt: 0, accountOver: 0};
  for (const r of rows) {
    for (const k of ['planned', 'came', 'gross', 'missedDays', 'missedSum', 'discount', 'due', 'paid', 'debt', 'over', 'accountDebt', 'accountOver'] as const) t[k] += r[k];
    for (const [m, v] of Object.entries(r.paidBy)) t.paidBy[m] = (t.paidBy[m] ?? 0) + v;
  }
  return t;
}

// Children worth a line: those who attend now, and anyone who came, paid or was charged in the period.
export function childrenSheet(s: State, from: string, to: string, noGroup = 'Без группы'): SheetGroup[] {
  const active = (c: Row) => c.status === 'Посещает' && (!c.start || c.start <= to)
    || s.attendance.some(a => a.childId === c.id && a.date >= from && a.date <= to && a.status === presentStatus)
    || s.ledger.some(l => l.childId === c.id && !l.void && l.date >= from && l.date <= to);
  const rows = s.children.filter(active).map(c => childSheetRow(s, c, from, to))
    .sort((a, b) => String(a.child.name).localeCompare(String(b.child.name), 'ru'));
  const groups: {id: string; name: string}[] = [...s.groups.map(g => ({id: String(g.id), name: String(g.name)}))];
  if (rows.some(r => !s.groups.some(g => g.id === r.child.groupId))) groups.push({id: '', name: noGroup});
  return groups.map(g => {
    const own = rows.filter(r => g.id ? r.child.groupId === g.id : !s.groups.some(x => x.id === r.child.groupId));
    return {id: g.id, name: g.name, rows: own, total: sumRows(own, {id: g.id, name: g.name})};
  }).filter(g => g.rows.length);
}

export function paidColumns(s: State, groups: SheetGroup[]) {
  return methodColumns(s, groups.flatMap(g => g.rows.flatMap(r => Object.keys(r.paidBy).map(methodKey => ({methodKey})))));
}

/** One row per operation: the lines of a payment paid in parts (cash + card …) become one row, parts = sum by payment type. */
export function mergeSplit<T extends Row>(lines: T[]): (T & {parts: Record<string, number>})[] {
  const out: (T & {parts: Record<string, number>})[] = [], bySplit = new Map<string, T & {parts: Record<string, number>}>();
  for (const l of lines) {
    const sum = Number(l.amount) || 0, key = paymentMethodKey(String(l.method || ''));
    const first = l.split ? bySplit.get(String(l.split)) : undefined;
    if (first) { (first as Row).amount = (Number(first.amount) || 0) + sum; if (usesPaymentMethod(l.type)) first.parts[key] = (first.parts[key] ?? 0) + sum; continue; }
    const row = {...l, amount: sum, parts: usesPaymentMethod(l.type) ? {[key]: sum} : {}};
    if (l.split) bySplit.set(String(l.split), row);
    out.push(row);
  }
  return out;
}

// Every payment of each child, the newest first, a payment made in parts (cash + card) as one row with its parts by payment type
// (the user, 24.12: a parent pays half three days ago and half today — the cashier must see the earlier payments and their type).
export function paymentsByChild(s: State) {
  const pays = s.ledger.filter(l => l.childId && l.type === 'payment' && !l.void).slice().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  const out = new Map<string, (Row & {parts: Record<string, number>})[]>();
  for (const p of mergeSplit(pays)) { const id = String(p.childId); (out.get(id) ?? out.set(id, []).get(id)!).push(p); }
  return out;
}
// Is this merged payment row the same payment as that line (the same id, or one part of the same split payment)?
export const samePayment = (a: Row, b: Row) => a.id === b.id || Boolean(a.split && a.split === b.split);
