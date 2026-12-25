// «Маржа»: what every group brings and costs, day by day (user 26.12: «bir kunga bolalarga qancha to'lov tushayapti har bitta
// guruhda va o'sha kunda bola qancha summalik narsa iste'mol qildi … internet, kommunal to'lovlar hammasi hisoblanib har bitta
// guruh ko'rinadi … kunlar bo'yicha keldi-ketdilarga qarab»). The clinic's program counts a margin of a service; here it is the
// margin of a group on a day.
//
//   income    the daily price of every child that came: (tariff − discount) / the days of a month (25), never more than the
//             tariff in a month — the same price as «по посещениям» (lib/usage.ts). A trial day is free.
//   food      what was taken from the food warehouse that day (its money), shared by the children that came and ate
//   household the same for the household warehouse
//   pay       salaries of the month spread over its working days: a teacher of a group to that group, the others to all
//   other     the other expenses of the month (rent, utilities, internet …) spread over its working days
//
// A month whose warehouse was not written off takes its purchases («Продукты», «Хозтовары») as an expense of the month
// instead, so food is counted once: by what was eaten where it is known, by what was bought where it is not.
// Money taken out that is not a cost of the kindergarten (the owner's dividends) is left out: the owner ticks which kinds of
// expenses enter the margin (settings.marginSkip; until chosen — everything but dividends).
// It is a calculation only: nothing is written to the ledger or the warehouse.
import {billingDays, isPresent, type Row, type State} from './model.ts';
import {moveSum, productUnit} from './units.ts';

export type Store = 'food' | 'household';
export type Eaten = {store: Store; name: string; qty: number; unit: string; sum: number};
export type PaySource = 'accrued' | 'paid' | 'plan' | 'none';
export type MonthFacts = {expenses: Record<string, number>; bought: Record<Store, number>; pay: Record<string, number>; paySource: PaySource};
/** What the margin is counted from — small enough to be given to a person who may see the margin but not the accounts. */
export type MarginFacts = {
  groups: {id: string; name: string}[];
  /** date → group → [children that came and pay, children that ate (with trial days), income, payments taken that day] */
  days: Record<string, Record<string, [number, number, number, number]>>;
  /** month → group → children that came at least once: the weight of the group in the shared expenses */
  active: Record<string, Record<string, number>>;
  eaten: Record<string, Eaten[]>;
  months: Record<string, MonthFacts>;
  /** salaries by the staff cards, by group ('' — everybody's): used for a month without accruals or payments */
  planPay: Record<string, number>;
  /** the days of the week the kindergarten works on (0 — Sunday) */
  weekdays: number[];
  /** kinds of expenses that are not a cost of the kindergarten: shown, not counted */
  skip: string[];
};
export const NO_GROUP = '';
const FOOD_KIND = 'Продукты', HOUSE_KIND = 'Хозтовары';
const add = (o: Record<string, number>, k: string, v: number) => { o[k] = (o[k] ?? 0) + v; };
const weekdayOf = (date: string) => new Date(date + 'T12:00:00Z').getUTCDay();

/** Kinds of expenses left out of the margin: the owner's choice, else the dividends. */
export const skippedKinds = (s: State, kinds: string[]) => Array.isArray(s.settings?.marginSkip) ? (s.settings.marginSkip as unknown[]).filter((k): k is string => typeof k === 'string') : kinds.filter(k => /дивиден/i.test(k));

export function marginFacts(s: State, since = ''): MarginFacts {
  const groupIds = new Set(s.groups.map(g => g.id)), groupOf = (id: unknown) => (typeof id === 'string' && groupIds.has(id) ? id : NO_GROUP);
  const days: MarginFacts['days'] = {}, active: MarginFacts['active'] = {}, seen = new Set<string>();
  const cell = (date: string, g: string) => ((days[date] ??= {})[g] ??= [0, 0, 0, 0]);
  const per = billingDays(s), byChild = new Map<string, Row[]>();
  for (const mark of s.attendance) if (mark.date >= since && isPresent(mark.status)) byChild.set(mark.childId, [...(byChild.get(mark.childId) ?? []), mark]);
  for (const child of s.children) {
    const marks = byChild.get(child.id);
    if (!marks) continue;
    const g = groupOf(child.groupId), daily = child.plan === 'За день', tariff = Math.max(0, (Number(child.fee) || 0) - (Number(child.discount) || 0)), from = String(child.start || '');
    const came = new Map<string, string[]>();
    for (const mark of marks) {
      cell(mark.date, g)[1]++;
      const month = mark.date.slice(0, 7), key = month + ':' + g + ':' + child.id;
      if (!seen.has(key)) { seen.add(key); add(active[month] ??= {}, g, 1); }
      if (mark.status !== 'Присутствует' || (from && mark.date < from)) continue;
      came.set(month, [...(came.get(month) ?? []), mark.date]);
    }
    for (const [month, dates] of came) {
      // the price of the month's first, second … day: the same count as lib/usage.ts, so the month's sums agree
      const off = Number(s.tuition?.[month + ':' + child.id]?.monthDiscount) || 0;
      const cost = (n: number) => Math.max(0, Math.round(daily ? n * tariff - off : Math.min(n, per) * Math.max(0, tariff - off) / per));
      [...new Set(dates)].sort().forEach((date, i) => { const c = cell(date, g); c[0]++; c[2] += cost(i + 1) - cost(i); });
    }
  }
  const products = new Map(s.products.map(p => [p.id, p])), eaten: MarginFacts['eaten'] = {};
  for (const move of s.stock) {
    if (move.kind !== 'out' || move.date < since) continue;
    const p = products.get(move.productId), store: Store = p?.store === 'household' ? 'household' : 'food', name = String(p?.name ?? '—');
    const list = eaten[move.date] ??= [], line = list.find(x => x.name === name && x.store === store);
    if (line) { line.qty += Number(move.qty) || 0; line.sum += moveSum(move); } else list.push({store, name, qty: Number(move.qty) || 0, unit: productUnit(p), sum: moveSum(move)});
  }
  const staffGroup = new Map(s.staff.map(x => [x.id, groupOf(x.groupId) || groupOf(s.groups.find(g => g.teacher && g.teacher === x.name)?.id)]));
  const months: MarginFacts['months'] = {}, accrued: Record<string, Record<string, number>> = {}, paid: Record<string, Record<string, number>> = {};
  const month = (m: string) => months[m] ??= {expenses: {}, bought: {food: 0, household: 0}, pay: {}, paySource: 'none'};
  const childGroup = new Map(s.children.map(c => [c.id, groupOf(c.groupId)]));
  for (const line of s.ledger) {
    if (line.void || typeof line.date !== 'string' || line.date < since.slice(0, 7)) continue;
    const m = line.date.slice(0, 7), amount = Number(line.amount) || 0;
    // the money parents brought that day: shown beside the income, the margin is not counted from it
    if ((line.type === 'payment' || line.type === 'refund') && childGroup.has(line.childId) && line.date >= since) cell(line.date, childGroup.get(line.childId)!)[3] += line.type === 'payment' ? amount : -amount;
    if (line.type === 'expense') {
      const kind = String(line.category || 'Прочее').trim() || 'Прочее';
      if (kind === FOOD_KIND) month(m).bought.food += amount; else if (kind === HOUSE_KIND) month(m).bought.household += amount; else add(month(m).expenses, kind, amount);
    } else if (line.type === 'salary') add(accrued[m] ??= {}, staffGroup.get(line.staffId) ?? NO_GROUP, amount);
    else if (line.type === 'salarypay') add(paid[m] ??= {}, staffGroup.get(line.staffId) ?? NO_GROUP, amount);
  }
  for (const m of new Set([...Object.keys(accrued), ...Object.keys(paid)])) { const f = month(m); f.pay = accrued[m] ?? paid[m]; f.paySource = accrued[m] ? 'accrued' : 'paid'; }
  const planPay: Record<string, number> = {};
  for (const x of s.staff) if (x.status === 'Работает' && Number(x.salary) > 0) add(planPay, staffGroup.get(x.id) ?? NO_GROUP, Number(x.salary));
  // the working days of the week: those on which children really come (a stray mark on a day off does not make it one)
  const byWeekday = Array(7).fill(0);
  for (const [date, groups] of Object.entries(days)) byWeekday[weekdayOf(date)] += Object.values(groups).reduce((a, c) => a + c[1], 0);
  const most = Math.max(...byWeekday), weekdays = most > 0 ? byWeekday.map((n, i) => (n >= most * 0.15 ? i : -1)).filter(i => i >= 0) : [1, 2, 3, 4, 5];
  const skip = skippedKinds(s, [...new Set(Object.values(months).flatMap(m => Object.keys(m.expenses)))]);
  return {groups: s.groups.map(g => ({id: g.id, name: String(g.name ?? '')})), days, active, eaten, months, planPay, weekdays, skip};
}

export type Cell = {kids: number; eat: number; income: number; paid: number; food: number; house: number; pay: number; other: number};
export const blankCell = (): Cell => ({kids: 0, eat: 0, income: 0, paid: 0, food: 0, house: 0, pay: 0, other: 0});
export const costOf = (c: Cell) => c.food + c.house + c.pay + c.other;
export const profitOf = (c: Cell) => c.income - costOf(c);
/** The margin as a share of the income, in percent; null where there is no income. */
export const shareOf = (c: Cell) => (c.income > 0 ? Math.round(profitOf(c) / c.income * 1000) / 10 : null);
const sum = (into: Cell, c: Cell) => { for (const k of Object.keys(into) as (keyof Cell)[]) into[k] += c[k]; return into; };

export type DayReport = {date: string; working: boolean; total: Cell; groups: Record<string, Cell>; eaten: Eaten[]};
export type MarginReport = {
  from: string; to: string; total: Cell; groups: {id: string; name: string; cell: Cell}[]; days: DayReport[];
  /** the expenses of the period by kind (salaries, rent, internet …): the part of every month that falls on the period's days */
  kinds: {kind: string; sum: number}[]; eaten: Eaten[];
  /** expenses of the period that were left out (dividends …): the whole kindergarten's, whatever group is looked at */
  skipped: {kind: string; sum: number}[];
  /** what the reader should know: a month counted by purchases, salaries taken from the staff cards */
  notes: {month: string; boughtFood: boolean; boughtHouse: boolean; paySource: PaySource}[];
};
const pad = (n: number) => String(n).padStart(2, '0');
function datesOf(from: string, to: string) {
  const out: string[] = [];
  for (let t = Date.parse(from + 'T12:00:00Z'), end = Date.parse(to + 'T12:00:00Z'); t <= end && out.length < 800; t += 86400e3) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
const lastOf = (m: string) => { const [y, mo] = m.split('-').map(Number); return m + '-' + pad(new Date(Date.UTC(y, mo, 0)).getUTCDate()); };

/** The margin of a period (from … to, both in): by group, by day and by kind of expense. `group` keeps one group only. */
export function marginReport(f: MarginFacts, from: string, to: string, group = 'all'): MarginReport {
  const names = new Map(f.groups.map(g => [g.id, g.name])), ids = [...f.groups.map(g => g.id), NO_GROUP];
  const perMonth = new Map<string, ReturnType<typeof monthPlan>>();
  function monthPlan(m: string) {
    const facts = f.months[m] ?? {expenses: {}, bought: {food: 0, household: 0}, pay: {}, paySource: 'none' as PaySource}, dates = datesOf(m + '-01', lastOf(m));
    // a working day: a working day of the week, or any day on which children came
    const work = dates.filter(d => f.weekdays.includes(weekdayOf(d)) || Object.values(f.days[d] ?? {}).some(c => c[1] > 0));
    const eatenSum = (store: Store) => dates.reduce((a, d) => a + (f.eaten[d] ?? []).reduce((b, e) => b + (e.store === store ? e.sum : 0), 0), 0);
    const boughtFood = eatenSum('food') <= 0 && facts.bought.food > 0, boughtHouse = eatenSum('household') <= 0 && facts.bought.household > 0;
    const weights = f.active[m] ?? {}, all = Object.values(weights).reduce((a, b) => a + b, 0);
    // salaries from the staff cards — only for a month in which children came (not for the months before the program)
    const hasPay = Object.values(facts.pay).some(v => v > 0), planned = all > 0 && Object.values(f.planPay).some(v => v > 0);
    const pay = hasPay ? facts.pay : planned ? f.planPay : {}, paySource: PaySource = hasPay ? facts.paySource : planned ? 'plan' : 'none';
    return {facts, work: new Set(work), n: Math.max(1, work.length), boughtFood, boughtHouse, pay, paySource, weights, all};
  }
  const skip = new Set(f.skip ?? []), skipped: Record<string, number> = {};
  const groups = Object.fromEntries(ids.map(id => [id, blankCell()])), kinds: Record<string, number> = {}, eatenAll = new Map<string, Eaten>(), days: DayReport[] = [], seenMonths = new Set<string>();
  const wanted = (id: string) => group === 'all' || group === id;
  for (const date of datesOf(from, to)) {
    const m = date.slice(0, 7), plan = perMonth.get(m) ?? perMonth.set(m, monthPlan(m)).get(m)!, marks = f.days[date] ?? {}, cells: Record<string, Cell> = Object.fromEntries(ids.map(id => [id, blankCell()]));
    seenMonths.add(m);
    for (const [g, [kids, eat, income, paid]] of Object.entries(marks)) { const c = cells[g] ?? (cells[g] = blankCell()); c.kids = kids; c.eat = eat; c.income = income; c.paid = paid; }
    const eaters = Object.values(cells).reduce((a, c) => a + c.eat, 0), working = plan.work.has(date);
    // a share of something common: by the children that ate that day; a day without children — by the month's children
    const shareBy = (g: string, byDay: boolean) => byDay && eaters > 0 ? cells[g].eat / eaters : plan.all > 0 ? (plan.weights[g] ?? 0) / plan.all : 1 / ids.length;
    const eaten = f.eaten[date] ?? [];
    const spend = (key: 'food' | 'house' | 'pay' | 'other', kind: string, amount: number, byDay: boolean, own?: string) => {
      if (!amount) return;
      for (const g of ids) { const part = own !== undefined ? (g === own ? amount : 0) : amount * shareBy(g, byDay); cells[g][key] += part; if (wanted(g)) add(kinds, kind, part); }
    };
    spend('food', FOOD_KIND, eaten.reduce((a, e) => a + (e.store === 'food' ? e.sum : 0), 0), true);
    spend('house', HOUSE_KIND, eaten.reduce((a, e) => a + (e.store === 'household' ? e.sum : 0), 0), true);
    if (working) {
      if (plan.boughtFood) spend('food', FOOD_KIND, plan.facts.bought.food / plan.n, false);
      if (plan.boughtHouse) spend('house', HOUSE_KIND, plan.facts.bought.household / plan.n, false);
      for (const [g, amount] of Object.entries(plan.pay)) spend('pay', 'Зарплата', amount / plan.n, false, g === NO_GROUP || !(g in cells) ? undefined : g);
      for (const [kind, amount] of Object.entries(plan.facts.expenses)) if (skip.has(kind)) add(skipped, kind, amount / plan.n); else spend('other', kind, amount / plan.n, false);
    }
    const shown = Object.fromEntries(Object.entries(cells).filter(([g]) => wanted(g))), total = Object.values(shown).reduce(sum, blankCell());
    for (const [g, c] of Object.entries(shown)) sum(groups[g] ??= blankCell(), c);
    for (const e of eaten) { const k = e.store + ':' + e.name, old = eatenAll.get(k); if (old) { old.qty += e.qty; old.sum += e.sum; } else eatenAll.set(k, {...e}); }
    days.push({date, working, total, groups: shown, eaten});
  }
  const rows = ids.filter(wanted).map(id => ({id, name: names.get(id) ?? '', cell: groups[id]})).filter(g => g.id !== NO_GROUP || g.cell.eat > 0 || g.cell.income > 0 || g.cell.paid !== 0);
  // the money of the children without a group stays in the total only when such children really came
  const total = rows.map(g => g.cell).reduce(sum, blankCell());
  return {from, to, total, groups: rows, days,
    kinds: Object.entries(kinds).map(([kind, v]) => ({kind, sum: v})).filter(k => k.sum > 0.5).sort((a, b) => b.sum - a.sum),
    eaten: [...eatenAll.values()].sort((a, b) => b.sum - a.sum),
    skipped: Object.entries(skipped).map(([kind, v]) => ({kind, sum: v})).filter(k => k.sum > 0.5).sort((a, b) => b.sum - a.sum),
    notes: [...seenMonths].sort().map(m => { const p = perMonth.get(m)!; return {month: m, boughtFood: p.boughtFood, boughtHouse: p.boughtHouse, paySource: p.paySource}; })};
}
