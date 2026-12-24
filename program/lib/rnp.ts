// RNP — the advertising funnel of the kindergarten by channel and by day, after the clinic's FMS RNP table:
// budget ($) → leads → called → qualified → booked (tour / trial day) → came → enrolled → first month's money.
// Until the kindergarten's targeting starts (user 25.12.2026: «nasib bo'lsa bog'cha uchun ham target yoqiladi … test
// ma'lumotlar bilan RNP oynasini yarataylik») the figures are TEST data made here from the month (same every time);
// later `RnpMonth` is to be filled from the CRM (leads by source, «Визит назначен», «Визит состоялся», «Зачислен»)
// and typed budgets / plans.

/** what is counted for a channel on one day (or summed over days) */
export type Figures = { budget: number; leads: number; called: number; qual: number; booked: number; came: number; won: number; sales: number };
/** what is typed as the plan of a channel; the rest of the plan is counted from it (as FMS lib/rnp-plan.ts) */
export type Plan = { budget: number; leads: number; lq: number; qb: number; bv: number; vw: number; check: number };
export type Block = { id: string; name: string; source: string; plan: Plan; /** plan keys typed by the head for this month */typed: string[]; days: Figures[] };
/** the plan cells a person types (action «rnpPlan» in lib/model.ts), with the row they stand in and the largest value */
export const PLAN_KEYS: { key: keyof Plan; row: string; max: number }[] = [
  { key: 'budget', row: 'budget', max: 1_000_000 }, { key: 'leads', row: 'leads', max: 100_000 },
  { key: 'lq', row: 'lq', max: 100 }, { key: 'qb', row: 'qb', max: 100 }, { key: 'bv', row: 'bv', max: 100 }, { key: 'vw', row: 'vw', max: 100 },
  { key: 'check', row: 'check', max: 1_000_000_000 },
];
/** typed plans: month → channel → key → value */
export type TypedPlans = Record<string, Record<string, Record<string, number>>>;
export type RnpMonth = { month: string; dayN: number; gone: number; rate: number; test: boolean; blocks: Block[] };

export const zero = (): Figures => ({ budget: 0, leads: 0, called: 0, qual: 0, booked: 0, came: 0, won: 0, sales: 0 });
export const add = (a: Figures, b: Figures): Figures => ({ budget: a.budget + b.budget, leads: a.leads + b.leads, called: a.called + b.called, qual: a.qual + b.qual, booked: a.booked + b.booked, came: a.came + b.came, won: a.won + b.won, sales: a.sales + b.sales });
export const total = (days: Figures[]) => days.reduce(add, zero());

type Unit = 'count' | 'usd' | 'sum' | 'pct';
/** a row of the table: how to get it from figures; `low` = smaller is better (prices); `typed` = the plan cell is typed */
export type Row = { key: string; label: string; unit: Unit; low?: boolean; typed?: boolean; get: (f: Figures, rate: number) => number | null };
const div = (a: number, b: number) => (b ? a / b : null);
const pct = (a: number, b: number) => (b ? (a / b) * 100 : null);
export const ROWS: Row[] = [
  { key: 'budget', label: 'Budget ($)', unit: 'usd', typed: true, get: (f) => f.budget },
  { key: 'leads', label: 'Lid soni', unit: 'count', typed: true, get: (f) => f.leads },
  { key: 'lprice', label: 'Lid narxi ($)', unit: 'usd', low: true, get: (f) => div(f.budget, f.leads) },
  { key: 'called', label: "Qo'ng'iroq qilindi", unit: 'count', get: (f) => f.called },
  { key: 'notcalled', label: "Hali qo'ng'iroq qilinmagan", unit: 'count', low: true, get: (f) => f.leads - f.called },
  { key: 'qual', label: 'Kval (sifatli lid)', unit: 'count', get: (f) => f.qual },
  { key: 'lq', label: 'Lid → Kval %', unit: 'pct', typed: true, get: (f) => pct(f.qual, f.leads) },
  { key: 'qprice', label: 'Kval narxi ($)', unit: 'usd', low: true, get: (f) => div(f.budget, f.qual) },
  { key: 'booked', label: 'Yozildi (ekskursiya / sinov kuni)', unit: 'count', get: (f) => f.booked },
  { key: 'qb', label: 'Kval → Yozildi %', unit: 'pct', typed: true, get: (f) => pct(f.booked, f.qual) },
  { key: 'came', label: 'Vizit (keldi)', unit: 'count', get: (f) => f.came },
  { key: 'bv', label: 'Yozildi → Vizit %', unit: 'pct', typed: true, get: (f) => pct(f.came, f.booked) },
  { key: 'vprice', label: 'Vizit narxi ($)', unit: 'usd', low: true, get: (f) => div(f.budget, f.came) },
  { key: 'won', label: 'Zachislen (shartnoma)', unit: 'count', get: (f) => f.won },
  { key: 'vw', label: 'Vizit → Zachislen %', unit: 'pct', typed: true, get: (f) => pct(f.won, f.came) },
  { key: 'cac', label: 'Bola narxi — CAC ($)', unit: 'usd', low: true, get: (f) => div(f.budget, f.won) },
  { key: 'sales', label: "Birinchi oy to'lovi (so'm)", unit: 'sum', get: (f) => f.sales },
  { key: 'check', label: "O'rtacha chek (so'm)", unit: 'sum', typed: true, get: (f) => div(f.sales, f.won) },
  { key: 'romi', label: 'ROMI %', unit: 'pct', get: (f, rate) => (f.budget ? ((f.sales / rate - f.budget) / f.budget) * 100 : null) },
];

/** the plan as figures: typed budget, leads, shares and the check; the counts follow from them */
export function planFigures(p: Plan): Figures {
  const qual = (p.leads * p.lq) / 100, booked = (qual * p.qb) / 100, came = (booked * p.bv) / 100, won = (came * p.vw) / 100;
  return { budget: p.budget, leads: p.leads, called: p.leads, qual, booked, came, won, sales: won * p.check };
}
export const sumPlans = (ps: Plan[]): Figures => ps.map(planFigures).reduce(add, zero());

/** forecast to the month's end: counts and money grow with the days gone, shares and prices follow from them */
export function forecast(f: Figures, gone: number, dayN: number): Figures | null {
  if (!gone || gone >= dayN) return null;
  const k = dayN / gone, r = (x: number) => x * k;
  return { budget: r(f.budget), leads: r(f.leads), called: r(f.called), qual: r(f.qual), booked: r(f.booked), came: r(f.came), won: r(f.won), sales: r(f.sales) };
}

/** how much of the plan is done, in percent; for a «smaller is better» row the other way round */
export function done(row: Row, fact: number | null, plan: number | null) {
  if (fact === null || plan === null || !plan) return null;
  return row.low ? (fact ? (plan / fact) * 100 : null) : (fact / plan) * 100;
}

// ---- test data ------------------------------------------------------------------------------------------------

export const RNP_CHANNEL_IDS = ['ig', 'fb', 'direct', 'tg', 'site', 'ref'];
const CHANNELS: { id: string; name: string; source: string; plan: Plan; paid: boolean; lead: number }[] = [
  { id: 'ig', name: 'Instagram (target)', source: 'Instagram', paid: true, lead: 5.2, plan: { budget: 900, leads: 170, lq: 45, qb: 55, bv: 75, vw: 45, check: 2_600_000 } },
  { id: 'fb', name: 'Facebook (target)', source: 'Реклама', paid: true, lead: 2.4, plan: { budget: 400, leads: 80, lq: 40, qb: 50, bv: 70, vw: 40, check: 2_600_000 } },
  { id: 'direct', name: 'Instagram Direct', source: 'Instagram', paid: false, lead: 1.6, plan: { budget: 0, leads: 50, lq: 55, qb: 60, bv: 75, vw: 50, check: 2_700_000 } },
  { id: 'tg', name: 'Telegram', source: 'Telegram', paid: false, lead: 0.9, plan: { budget: 0, leads: 30, lq: 50, qb: 55, bv: 70, vw: 45, check: 2_600_000 } },
  { id: 'site', name: 'Sayt / Google', source: 'Сайт', paid: true, lead: 0.7, plan: { budget: 150, leads: 25, lq: 50, qb: 55, bv: 75, vw: 45, check: 2_700_000 } },
  { id: 'ref', name: 'Tavsiya (sarafan)', source: 'Рекомендация', paid: false, lead: 0.6, plan: { budget: 0, leads: 20, lq: 80, qb: 75, bv: 85, vw: 70, check: 2_800_000 } },
];
/** a small seeded random (mulberry32), so a month's test figures are the same on every opening */
function seeded(text: string) {
  let a = [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0, 1779033703);
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

/** the test month: past months whole, the running month up to yesterday (today is not over), future months empty */
export function sampleMonth(month: string, today: string, typed: TypedPlans = {}, rate = 12_800): RnpMonth {
  const dayN = daysIn(month), ym = today.slice(0, 7);
  const gone = month < ym ? dayN : month > ym ? 0 : Number(today.slice(8, 10)) - 1;
  const blocks = CHANNELS.map((c) => {
    const rnd = seeded(month + ':' + c.id), take = (n: number, share: number) => { let k = 0; for (let i = 0; i < n; i++) if (rnd() < share) k++; return k; };
    const days = Array.from({ length: dayN }, (_, i) => {
      if (i >= gone) return zero();
      const weekday = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, i + 1)).getUTCDay();
      const quiet = weekday === 0 ? 0.45 : weekday === 6 ? 0.7 : 1;
      const leads = Math.max(0, Math.round(c.lead * quiet * (0.55 + rnd() * 0.9)));
      const called = take(leads, 0.93), qual = take(called, c.plan.lq / 100 * (0.85 + rnd() * 0.3));
      const booked = take(qual, c.plan.qb / 100 * (0.85 + rnd() * 0.3)), came = take(booked, c.plan.bv / 100), won = take(came, c.plan.vw / 100 * (0.8 + rnd() * 0.4));
      const sales = won * (rnd() < 0.3 ? 2_200_000 : rnd() < 0.5 ? 2_600_000 : 2_800_000);
      const budget = c.paid ? Math.round((c.plan.budget / dayN) * quiet * (0.8 + rnd() * 0.4) * 100) / 100 : 0;
      return { budget, leads, called, qual, booked, came, won, sales };
    });
    const own = typed[month]?.[c.id] ?? {}, keys = PLAN_KEYS.map((k) => k.key).filter((k) => typeof own[k] === 'number');
    return { id: c.id, name: c.name, source: c.source, plan: { ...c.plan, ...Object.fromEntries(keys.map((k) => [k, own[k]])) }, typed: keys, days };
  });
  return { month, dayN, gone, rate, test: true, blocks };
}
