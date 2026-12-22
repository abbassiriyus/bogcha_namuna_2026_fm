// KPI of the staff (the user, 22.12: «KPI_сотрудников_Namuna_Baby_Показатели.csv … har bitta hodim uchun kpi hisoblashi
// kerak, tarbiyachilarga»): every position of the file has its indicators with a goal and a weight; a month gives each
// employee a score 0–100. What the base already knows is counted by itself (the group's attendance, lateness from «Приход
// и уход», how full the kindergarten is, the CRM conversion); the rest the head types in, and a typed figure always wins
// over the counted one. An indicator nobody filled is left out and the score is counted from the filled ones.
import type {Row, State} from './model.ts';
import {staffTimesheet} from './staff-time.ts';

/** pct: a share in %, the more the better; rating: a mark out of 5; count0: how many times, the goal is none;
 *  max100: a share in %, at most 100 is right. */
export type KpiKind = 'pct' | 'rating' | 'count0' | 'max100';
export type KpiItem = {key: string; name: string; how: string; goal: string; target: number; weight: number; kind: KpiKind; auto?: boolean};
export type KpiRole = {id: string; name: string; positions: string[]; items: KpiItem[]};

const discipline = (weight: number, how = 'Опоздания, нарушения по камерам'): KpiItem =>
  ({key: 'discipline', name: 'Режим и дисциплина', how, goal: '0 нарушений', target: 0, weight, kind: 'count0', auto: true});
const safety = (weight: number): KpiItem => ({key: 'safety', name: 'Безопасность детей', how: 'Травмы и инциденты за месяц', goal: '0', target: 0, weight, kind: 'count0'});

export const KPI_ROLES: KpiRole[] = [
  {id: 'teacher', name: 'Воспитатель', positions: ['Воспитатель'], items: [
    {key: 'attendance', name: 'Посещаемость детей группы', how: 'Дни присутствия / рабочие дни × дети', goal: '≥ 85%', target: 85, weight: 20, kind: 'pct', auto: true},
    {key: 'parents', name: 'Удовлетворённость родителей', how: 'Ежемесячный опрос, средняя оценка', goal: '≥ 4,5 из 5', target: 4.5, weight: 20, kind: 'rating'},
    {key: 'lessons', name: 'Выполнение плана занятий', how: 'Проведённые занятия / по плану', goal: '100%', target: 100, weight: 20, kind: 'pct'},
    safety(20),
    discipline(10),
    {key: 'retention', name: 'Удержание детей', how: 'Ушедшие из группы по вине персонала', goal: '0', target: 0, weight: 10, kind: 'count0'},
  ]},
  {id: 'assistant', name: 'Помощник воспитателя', positions: ['Помощник воспитателя'], items: [
    {key: 'sanitary', name: 'Санитарное состояние группы', how: 'Чек-лист проверок, % выполнения', goal: '≥ 95%', target: 95, weight: 30, kind: 'pct'},
    {key: 'regime', name: 'Питание и сон по режиму', how: 'Проверки по графику, % без замечаний', goal: '100%', target: 100, weight: 20, kind: 'pct'},
    safety(20),
    discipline(15),
    {key: 'teacherMark', name: 'Оценка воспитателя', how: 'Оценка воспитателя группы', goal: '≥ 4,5 из 5', target: 4.5, weight: 15, kind: 'rating'},
  ]},
  {id: 'manager', name: 'Администратор / менеджер', positions: ['Администратор', 'Менеджер'], items: [
    {key: 'fill', name: 'Наполняемость сада', how: 'Дети / количество мест', goal: '≥ 90%', target: 90, weight: 25, kind: 'pct', auto: true},
    {key: 'conversion', name: 'Конверсия заявок в договоры', how: 'Новые договоры / заявки', goal: '≥ 30%', target: 30, weight: 20, kind: 'pct', auto: true},
    {key: 'onTime', name: 'Оплата в срок', how: 'Оплачено в срок / начислено', goal: '≥ 95%', target: 95, weight: 20, kind: 'pct'},
    {key: 'prepay', name: 'Продажа предоплаты', how: 'Договоры с предоплатой 3/6/12 мес / план', goal: '100% плана', target: 100, weight: 15, kind: 'pct'},
    {key: 'complaints', name: 'Работа с жалобами', how: 'Жалобы закрыты за 24 часа / все', goal: '100%', target: 100, weight: 10, kind: 'pct'},
    {key: 'reports', name: 'Отчётность в срок', how: 'Отчёты сданы вовремя / все', goal: '100%', target: 100, weight: 10, kind: 'pct'},
  ]},
  {id: 'cook', name: 'Повар', positions: ['Повар'], items: [
    {key: 'menu', name: 'Соблюдение меню и норм', how: 'Проверки меню и порций, % без замечаний', goal: '100%', target: 100, weight: 25, kind: 'pct'},
    {key: 'kitchen', name: 'Санитария кухни', how: 'Внутренние проверки и СЭС (замечаний)', goal: '0 замечаний', target: 0, weight: 25, kind: 'count0'},
    {key: 'feedback', name: 'Отзывы о питании', how: 'Опрос родителей, остатки еды', goal: '≥ 4,5 из 5', target: 4.5, weight: 20, kind: 'rating'},
    {key: 'usage', name: 'Расход продуктов', how: 'Фактический расход / норма', goal: '≤ 100%', target: 100, weight: 20, kind: 'max100'},
    discipline(10, 'Опоздания, выдача питания по графику'),
  ]},
  {id: 'tech', name: 'Тех. персонал', positions: ['Тех. персонал'], items: [
    {key: 'clean', name: 'Чистота помещений', how: 'Чек-лист уборки, % выполнения', goal: '≥ 95%', target: 95, weight: 40, kind: 'pct'},
    {key: 'requests', name: 'Выполнение заявок', how: 'Заявки закрыты в срок / все', goal: '≥ 90%', target: 90, weight: 20, kind: 'pct'},
    {key: 'territory', name: 'Безопасность территории', how: 'Инциденты, пропуск посторонних', goal: '0', target: 0, weight: 20, kind: 'count0'},
    discipline(20),
  ]},
];

export const kpiRoleOf = (staff: Row | undefined) => KPI_ROLES.find(r => r.positions.includes(String(staff?.role ?? '')));
export const kpiItem = (staff: Row | undefined, key: string) => kpiRoleOf(staff)?.items.find(i => i.key === key);
/** The largest figure that may be typed for an indicator. */
export const kpiMax = (i: KpiItem) => i.kind === 'rating' ? 5 : i.kind === 'count0' ? 999 : i.kind === 'max100' ? 500 : 100;

/** How much of an indicator is reached, 0–100. Rules shown on the page: a share or a mark — in proportion to the goal;
 *  «0 times» — none 100, once 50, twice or more 0; «≤ 100%» — each % over the norm takes 5 off. */
export function kpiScore(i: KpiItem, value: number) {
  if (!Number.isFinite(value)) return 0;
  if (i.kind === 'count0') return value <= 0 ? 100 : value < 2 ? 50 : 0;
  if (i.kind === 'max100') return value <= i.target ? 100 : Math.max(0, Math.round(100 - (value - i.target) * 5));
  return Math.max(0, Math.min(100, Math.round(value / i.target * 1000) / 10));
}

const sameName = (a: unknown, b: unknown) => String(a ?? '').trim().toLowerCase().replace(/\s+/g, ' ') === String(b ?? '').trim().toLowerCase().replace(/\s+/g, ' ') && String(a ?? '').trim() !== '';
/** The groups of a teacher: chosen on the card, or the groups whose «Воспитатель» is written with the same name. */
export function groupsOf(s: State, staff: Row) {
  return s.groups.filter(g => (staff.groupId && g.id === staff.groupId) || (!staff.groupId && sameName(g.teacher, staff.name)));
}
const monthEnd = (month: string) => { const [y, m] = month.split('-').map(Number); return month + '-' + String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0'); };

/** Attendance of the children of some groups in a month: present days / (the group's working days × its children). A working
 *  day of a group is a day when anything was marked in it; a child counts from its first day in the kindergarten. */
export function groupAttendance(s: State, groupIds: string[], month: string) {
  const ids = new Set(groupIds), kids = s.children.filter(c => ids.has(String(c.groupId)) && c.status === 'Посещает');
  const of = new Map(kids.map(c => [String(c.id), c]));
  const days = new Map<string, Set<string>>(); // group -> working days
  let present = 0;
  for (const a of s.attendance) {
    if (!String(a.date).startsWith(month)) continue;
    const c = of.get(String(a.childId));
    if (!c) continue;
    (days.get(String(c.groupId)) ?? days.set(String(c.groupId), new Set()).get(String(c.groupId))!).add(String(a.date));
    if (a.status === 'Присутствует' && (!c.start || a.date >= c.start)) present++;
  }
  let possible = 0;
  for (const c of kids) for (const d of days.get(String(c.groupId)) ?? []) if (!c.start || d >= c.start) possible++;
  return {present, possible, children: kids.length, days: Math.max(0, ...[...days.values()].map(x => x.size)), rate: possible ? Math.round(present * 1000 / possible) / 10 : null};
}

export type KpiLine = {item: KpiItem; counted: number | null; countedNote: string; typed: number | null; value: number | null; score: number | null; points: number | null};
export type KpiCard = {staff: Row; role: KpiRole; groups: Row[]; lines: KpiLine[]; filled: number; total: number | null};

/** One employee's KPI for a month. */
export function kpiCard(s: State, staff: Row, month: string): KpiCard | null {
  const role = kpiRoleOf(staff);
  if (!role) return null;
  const typed = s.kpi?.[month]?.[String(staff.id)] ?? {}, groups = role.id === 'teacher' ? groupsOf(s, staff) : [];
  const counted = (i: KpiItem): [number | null, string] => {
    if (i.key === 'attendance') {
      if (!groups.length) return [null, 'группа не указана'];
      const a = groupAttendance(s, groups.map(g => String(g.id)), month);
      return a.rate === null ? [null, 'нет отметок за месяц'] : [a.rate, a.present + ' / ' + a.possible + ' (' + a.children + ' дет., ' + a.days + ' раб. дн.)'];
    }
    if (i.key === 'discipline') {
      const t = staffTimesheet(s, month + '-01', monthEnd(month)).find(p => p.staff.id === staff.id);
      if (!t || !t.days.length) return [null, 'нет записей «Приход и уход»'];
      return [t.late + t.absent, 'опозданий ' + t.late + (t.absent ? ', не пришёл ' + t.absent : '') + ' — из «Приход и уход»'];
    }
    if (i.key === 'fill') {
      const kids = s.children.filter(c => c.status === 'Посещает').length, seats = s.groups.reduce((v, g) => v + (Number(g.capacity) || 0), 0);
      return seats ? [Math.round(kids * 1000 / seats) / 10, kids + ' / ' + seats + ' мест'] : [null, 'места не указаны'];
    }
    if (i.key === 'conversion') {
      const leads = (s.crm?.leads ?? []).filter(l => !l.mergedInto && String(l.created).startsWith(month));
      if (!leads.length) return [null, 'заявок за месяц нет'];
      const won = leads.filter(l => l.stage === 'won').length;
      return [Math.round(won * 1000 / leads.length) / 10, won + ' договоров / ' + leads.length + ' заявок'];
    }
    return [null, ''];
  };
  const lines = role.items.map((item): KpiLine => {
    const [c, note] = item.auto ? counted(item) : [null, ''];
    const t = typeof typed[item.key] === 'number' ? typed[item.key] : null;
    // discipline: what the cameras saw is typed and added to the lateness the base counted
    const value = item.key === 'discipline' ? (c === null && t === null ? null : (c ?? 0) + (t ?? 0)) : t ?? c;
    const score = value === null ? null : kpiScore(item, value);
    return {item, counted: c, countedNote: note, typed: t, value, score, points: score === null ? null : Math.round(score * item.weight) / 100};
  });
  const done = lines.filter(l => l.score !== null), weight = done.reduce((v, l) => v + l.item.weight, 0);
  const total = weight ? Math.round(done.reduce((v, l) => v + l.score! * l.item.weight, 0) / weight * 10) / 10 : null;
  return {staff, role, groups, lines, filled: done.length, total};
}

/** Every working employee whose position has a KPI, for a month. */
export function kpiCards(s: State, month: string) {
  return s.staff.filter(x => x.status !== 'Не работает').map(x => kpiCard(s, x, month)).filter((c): c is KpiCard => c !== null)
    .sort((a, b) => KPI_ROLES.indexOf(a.role) - KPI_ROLES.indexOf(b.role) || String(a.staff.name).localeCompare(String(b.staff.name), 'ru'));
}

/** Teachers written on the groups who have no employee card yet. */
export function teachersWithoutCard(s: State) {
  return s.groups.filter(g => String(g.teacher ?? '').trim() && !s.staff.some(x => x.groupId === g.id || sameName(x.name, g.teacher)));
}
