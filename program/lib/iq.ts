// «IQ o'yinlar»: short games for the kindergarten's children (3–7 years) that train and measure four abilities — memory,
// quickness, visual attention and logic (user 25.12: «bog'cha bolalari uchun IQ, har xil o'yin … tez bajarishiga qarab IQ test»).
// A game gives raw figures (right, wrong, time); the points 0–100 are counted here from accuracy and speed against what is
// usual for the child's age. The «IQ-индекс» compares the child with children of the same age (100 is average, 15 is one
// standard deviation): with the kindergarten's own results once enough children of that age have played, before that with
// starting norms. It is a game index for the teacher — not a medical IQ test.
export type Ability = 'memory' | 'speed' | 'attention' | 'logic';
export const ABILITIES: Ability[] = ['memory', 'speed', 'attention', 'logic'];
// The second fifteen (user 25.12: «yana ham o'yinlar yarat, murakkabroq bo'lsin, bir xillik bo'lib qolmasin») are played in
// other ways than «press the right picture»: a maze, a picture put together from pieces, hats that change places, balloons
// that fly away, numbers pressed in their order, a table with an empty cell.
export const GAMES = [
  {id: 'pairs', ability: 'memory', icon: '🃏'},
  {id: 'sequence', ability: 'memory', icon: '🎵'},
  {id: 'missing', ability: 'memory', icon: '❓'},
  {id: 'where', ability: 'memory', icon: '📍'},
  {id: 'basket', ability: 'memory', icon: '🛒'},
  {id: 'changed', ability: 'memory', icon: '🔄'},
  {id: 'gift', ability: 'memory', icon: '🎁'},
  {id: 'catch', ability: 'speed', icon: '⚡'},
  {id: 'collect', ability: 'speed', icon: '🧺'},
  {id: 'color', ability: 'speed', icon: '🎨'},
  {id: 'balloons', ability: 'speed', icon: '🎈'},
  {id: 'trail', ability: 'speed', icon: '👣'},
  {id: 'fish', ability: 'speed', icon: '🐠'},
  {id: 'odd', ability: 'attention', icon: '👀'},
  {id: 'shadow', ability: 'attention', icon: '🌑'},
  {id: 'same', ability: 'attention', icon: '🔎'},
  {id: 'bigger', ability: 'attention', icon: '📏'},
  {id: 'cups', ability: 'attention', icon: '🎩'},
  {id: 'diff', ability: 'attention', icon: '🧐'},
  {id: 'half', ability: 'attention', icon: '🌗'},
  {id: 'pattern', ability: 'logic', icon: '🧩'},
  {id: 'more', ability: 'logic', icon: '⚖️'},
  {id: 'count', ability: 'logic', icon: '🔢'},
  {id: 'matrix', ability: 'logic', icon: '🔲'},
  {id: 'maze', ability: 'logic', icon: '🧀'},
  {id: 'sort', ability: 'logic', icon: '📦'},
  {id: 'puzzle', ability: 'logic', icon: '🖼️'},
  {id: 'math', ability: 'logic', icon: '➕'},
  {id: 'link', ability: 'logic', icon: '🔗'},
] as const;
export type GameId = (typeof GAMES)[number]['id'];
export const gameOf = (id: unknown) => GAMES.find(g => g.id === id);
/**
 * The IQ test: five games one after another, about five minutes — one of every ability and a fifth of any. The games are
 * taken in turn from the short ones of each ability, so that the next test is not the same again (pick deals from a deck).
 */
export const TEST_POOL: Record<Ability, GameId[]> = {
  memory: ['pairs', 'missing', 'where', 'basket', 'changed', 'gift'],
  speed: ['catch', 'color', 'balloons', 'trail', 'fish'],
  attention: ['odd', 'shadow', 'same', 'cups', 'diff', 'half'],
  logic: ['pattern', 'more', 'matrix', 'sort', 'link', 'math'],
};
export function testGames(pick: <T>(key: string, items: readonly T[], skip: readonly T[]) => T): GameId[] {
  const games = ABILITIES.map(a => pick('test-' + a, TEST_POOL[a], []));
  return [...games, pick('test-more', ABILITIES.flatMap(a => TEST_POOL[a]), games)];
}
export type Metrics = {right: number; wrong: number; ms: number; level?: number};
export type IqRow = {id: string; date: string; childId: string; game: string; score: number; ms: number; n: number; age: number; lv?: number; by?: string};

/** The games are built for 3–7 years: a younger or older child plays the nearest level. */
export const playAge = (age: number) => Math.min(7, Math.max(3, Math.floor(Number(age)) || 5));
// Every game has five levels (user 25.12: «darajali bo'lsin»): the child starts at the level of the age (3 years — the 1st,
// 7 years — the 5th); three stars open the next one. A level above the age gives more points, a level below fewer, so that
// the points of children of different ages stay comparable. The IQ test is always played at the level of the age.
export const LEVELS = 5, PASS = 80;
export const ageLevel = (age: number) => playAge(age) - 2;
export const validLevel = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= LEVELS;
/** Full years on a date; 0 when the birth date is not known. */
export function ageOn(birth: unknown, date: string) {
  if (typeof birth !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(birth) || birth > date) return 0;
  const years = Number(date.slice(0, 4)) - Number(birth.slice(0, 4)) - (date.slice(5) < birth.slice(5) ? 1 : 0);
  return years >= 0 && years < 100 ? years : 0;
}

// what is usual at levels 1–5 (the levels of 3, 4, 5, 6, 7 years): milliseconds for one answer (a pair, a caught star, a found picture)
const REF: Record<string, number[]> = {
  pairs: [9000, 8000, 7500, 7000, 6500], missing: [7000, 6000, 5000, 4500, 4000], where: [4000, 3500, 3000, 2600, 2300],
  catch: [1500, 1300, 1100, 950, 850], collect: [3000, 2500, 2000, 1700, 1500], color: [3500, 3000, 2500, 2200, 1900],
  odd: [6000, 5000, 4500, 4000, 3500], shadow: [5000, 4200, 3600, 3200, 2800], same: [6000, 5000, 4500, 4000, 3500],
  bigger: [4500, 3800, 3300, 2900, 2600], pattern: [8000, 7000, 6000, 5500, 5000], more: [5000, 4200, 3600, 3200, 2800],
  count: [8000, 7000, 6000, 5000, 4500],
  // the second fifteen: a remembered thing, a balloon, a number in the row, a hat, a difference, a step of the maze, a piece
  basket: [4500, 4000, 3500, 3000, 2700], changed: [6500, 6000, 5500, 5000, 4500], gift: [6000, 5200, 4600, 4200, 3800],
  balloons: [2800, 2500, 2200, 2000, 1800], trail: [3000, 2500, 2000, 1700, 1500], fish: [3200, 2800, 2400, 2100, 1900],
  cups: [4000, 3500, 3200, 3000, 2800], diff: [7000, 6000, 5500, 5000, 4500], half: [5500, 5000, 4500, 4000, 3600],
  matrix: [9000, 8000, 7500, 7000, 6500], maze: [2600, 2200, 1900, 1700, 1500], sort: [4500, 3800, 3300, 3000, 2700],
  puzzle: [7000, 6000, 5500, 5000, 5000], math: [9000, 8000, 7000, 6500, 6000], link: [6000, 5200, 4600, 4200, 3800],
};
// «Ketma-ketlik»: how long a row a child of the age usually repeats
const SPAN = [2, 3, 3.5, 4, 4.5];
const whole = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(v)));
export const validMetrics = (m: any): boolean => Boolean(m) && [m.right, m.wrong].every(v => Number.isInteger(v) && v >= 0 && v <= 500)
  && Number.isInteger(m.ms) && m.ms >= 0 && m.ms <= 3_600_000 && (m.level === undefined || (Number.isInteger(m.level) && m.level >= 0 && m.level <= 20));

/**
 * Points 0–100 of one game: 60% accuracy, 40% speed (twice as fast as usual for the level gives the whole speed part),
 * and 8 points for every level above the child's age (minus 8 for every level below). An average child at the level of
 * the age — most answers right at the usual pace — gets about 70.
 */
export function scoreOf(game: string, age: number, m: Metrics, lv = ageLevel(age)) {
  const a = lv - 1;
  // the row a child repeats is measured against the age; the level only changes the number of pictures
  if (game === 'sequence') return whole(70 + ((m.level ?? 0) - SPAN[playAge(age) - 3]) * 15, 5, 100);
  const ref = REF[game];
  if (!ref || m.right <= 0) return 5;
  const accuracy = m.right / (m.right + m.wrong), speed = Math.min(2, ref[a] / Math.max(1, m.ms / m.right)) / 2;
  return whole(100 * (0.6 * accuracy + 0.4 * speed) + (lv - ageLevel(age)) * 8, 5, 100);
}
export const stars = (score: number) => (score >= 80 ? 3 : score >= 55 ? 2 : 1);

/** A played game joins the child's day: the best points of the day stay, the plays are counted. */
export function addIq(rows: IqRow[], who: {childId: string; date: string; age: number; by?: string}, game: string, score: number, ms: number, lv?: number) {
  const id = `${who.date}:${who.childId}:${game}`, old = rows.find(r => r.id === id);
  if (!old) rows.push({id, date: who.date, childId: who.childId, game, score, ms, n: 1, age: who.age, ...(lv ? {lv} : {}), ...(who.by ? {by: who.by} : {})});
  else { old.n++; if (score > old.score) { old.score = score; old.ms = ms; if (lv) old.lv = lv; } }
  return rows;
}
const daysBefore = (date: string, days: number) => new Date(Date.parse(date + 'T00:00:00Z') - days * 86400e3).toISOString().slice(0, 10);
/** Days older than half a year are folded into one row a month (the best points, all plays), so the base does not grow. */
export function foldIq(rows: IqRow[], today: string) {
  const cut = daysBefore(today, 183).slice(0, 7) + '-01';
  if (!rows.some(r => r.date.length === 10 && r.date < cut)) return rows;
  const out: IqRow[] = [], months = new Map<string, IqRow>();
  for (const r of rows) {
    if (r.date >= cut) { out.push(r); continue; }
    const month = r.date.slice(0, 7), id = `${month}:${r.childId}:${r.game}`, m = months.get(id);
    if (!m) months.set(id, {...r, id, date: month});
    else { m.n += r.n; if (r.score > m.score) { m.score = r.score; m.ms = r.ms; m.age = r.age; if (r.lv) m.lv = r.lv; } }
  }
  return [...months.values(), ...out];
}

/** The level open to the child in every game: that of the age, or one above the highest level passed with three stars. */
export function levelsOf(rows: IqRow[], childId: string, age: number) {
  const start = ageLevel(age), out: Record<string, number> = Object.fromEntries(GAMES.map(g => [g.id, start]));
  for (const r of rows) if (r.childId === childId && r.score >= PASS && r.game in out) out[r.game] = Math.min(LEVELS, Math.max(out[r.game], (r.lv ?? start) + 1));
  return out;
}

export type Norm = {mean: number; sd: number; own: boolean};
const START: Norm = {mean: 70, sd: 12, own: false}, OWN_FROM = 12, WINDOW = 120;
type Latest = Map<string, Map<string, IqRow>>;
/** The latest result of every child in every game within the last four months. */
export function latestIq(rows: IqRow[], today: string): Latest {
  const from = daysBefore(today, WINDOW), out: Latest = new Map();
  for (const r of rows) {
    if (r.date.length !== 10 || r.date < from || r.date > today) continue;
    const mine = out.get(r.childId) ?? new Map<string, IqRow>(), old = mine.get(r.game);
    if (!old || r.date > old.date) mine.set(r.game, r);
    out.set(r.childId, mine);
  }
  return out;
}
/** Norms by game and age: the kindergarten's own once 12 children of the age have played the game, else the starting ones. */
export function normsOf(latest: Latest) {
  const scores = new Map<string, number[]>();
  for (const games of latest.values()) for (const r of games.values()) { const k = r.game + ':' + playAge(r.age); scores.set(k, [...(scores.get(k) ?? []), r.score]); }
  const norms = new Map<string, Norm>();
  for (const [k, v] of scores) {
    if (v.length < OWN_FROM) continue;
    const mean = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length - 1));
    norms.set(k, {mean, sd: Math.max(6, sd), own: true});
  }
  return (game: string, age: number) => norms.get(game + ':' + playAge(age)) ?? START;
}
export type Profile = {abilities: Record<Ability, number | null>; index: number | null; games: Record<string, IqRow>; plays: number; last: string; own: boolean};
/**
 * A child's picture: points by ability (the mean of the latest games of the ability) and the IQ-индекс — given once games of
 * at least three abilities are played, so that one lucky game is not called an IQ.
 */
export function profileOf(rows: IqRow[], childId: string, today: string, latest = latestIq(rows, today), norm = normsOf(latest)): Profile {
  const mine = latest.get(childId) ?? new Map<string, IqRow>(), abilities = {} as Record<Ability, number | null>, z: number[] = [];
  let own = false;
  for (const ability of ABILITIES) {
    const played = GAMES.filter(g => g.ability === ability).map(g => mine.get(g.id)).filter((r): r is IqRow => Boolean(r));
    abilities[ability] = played.length ? Math.round(played.reduce((a, r) => a + r.score, 0) / played.length) : null;
    if (played.length) z.push(played.reduce((a, r) => { const n = norm(r.game, r.age); own ||= n.own; return a + (r.score - n.mean) / n.sd; }, 0) / played.length);
  }
  const all = rows.filter(r => r.childId === childId);
  return {abilities, index: z.length >= 3 ? whole(100 + 15 * z.reduce((a, b) => a + b, 0) / z.length, 60, 140) : null, games: Object.fromEntries(mine),
    plays: all.reduce((a, r) => a + r.n, 0), last: all.reduce((a, r) => (r.date > a ? r.date : a), ''), own};
}
/** How the index reads (Russian keys of the interface). */
export const indexWord = (index: number | null) => index === null ? '' : index >= 120 ? 'Очень высокий' : index >= 110 ? 'Выше среднего' : index >= 90 ? 'Средний' : index >= 80 ? 'Ниже среднего' : 'Нужны занятия';
