// Children whose attendance is falling: for any period, each attending child's share of his group's working days
// (a day with any attendance mark in the group; the whole kindergarten's for a child without a group), against the period of the same length just before; plus days missed in a row
// at the end of the period and the reasons written for the absences.
import {isPresent, type Row, type State} from './model.ts';

const DAY = 86400000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const at = (d: string) => Date.parse(d + 'T00:00:00Z');
export const shiftDays = (d: string, n: number) => iso(at(d) + n * DAY);

export type DropOptions = {from: string; to: string; drop: number; low: number; streak: number; groupId?: string};
export type DropReason = 'drop' | 'low' | 'streak';
export type DropRow = {
  child: Row; worked: number; came: number; rate: number | null;
  prevWorked: number; prevCame: number; prevRate: number | null; change: number | null;
  streak: number; lastCame: string; ill: number; asked: number; noReason: number; reasons: DropReason[];
};
const round1 = (v: number) => Math.round(v * 10) / 10;

export function workedDays(s: State, from: string, to: string) {
  return [...new Set(s.attendance.filter(a => a.date >= from && a.date <= to).map(a => String(a.date)))].sort();
}

export function attendanceDrop(s: State, o: DropOptions) {
  const length = Math.round((at(o.to) - at(o.from)) / DAY) + 1;
  const prevTo = shiftDays(o.from, -1), prevFrom = shiftDays(o.from, -length);
  const worked = workedDays(s, o.from, o.to), prevWorked = workedDays(s, prevFrom, prevTo);
  const marks = new Map<string, Row>(), groupOf = new Map(s.children.map(c => [c.id, String(c.groupId || '')]));
  const groupDays = new Map<string, Set<string>>();
  for (const a of s.attendance) if (a.date >= prevFrom && a.date <= o.to) {
    marks.set(a.childId + '|' + a.date, a);
    const g = groupOf.get(a.childId);
    if (g) (groupDays.get(g) ?? groupDays.set(g, new Set()).get(g)!).add(String(a.date));
  }
  const rows: DropRow[] = s.children
    .filter(c => c.status === 'Посещает' && (!o.groupId || c.groupId === o.groupId) && (!c.start || c.start <= o.to))
    .map(child => {
      const own = (days: string[]) => days.filter(d => !child.start || d >= child.start);
      const days = child.groupId ? groupDays.get(String(child.groupId)) : undefined;
      const inGroup = (list: string[]) => child.groupId ? list.filter(d => days?.has(d)) : list;
      const here = own(inGroup(worked)), before = own(inGroup(prevWorked));
      const present = (d: string) => { const m = marks.get(child.id + '|' + d); return Boolean(m && isPresent(m.status)); };
      const came = here.filter(present).length, prevCame = before.filter(present).length;
      const rate = here.length ? round1(came / here.length * 100) : null, prevRate = before.length ? round1(prevCame / before.length * 100) : null;
      let streak = 0;
      for (let i = here.length - 1; i >= 0 && !present(here[i]); i--) streak++;
      const lastCame = [...s.attendance].filter(a => a.childId === child.id && a.date <= o.to && isPresent(a.status)).map(a => String(a.date)).sort().pop() ?? '';
      const count = (status: string) => here.filter(d => marks.get(child.id + '|' + d)?.status === status).length;
      const change = rate !== null && prevRate !== null ? round1(rate - prevRate) : null;
      const reasons: DropReason[] = [];
      if (change !== null && change <= -o.drop) reasons.push('drop');
      if (rate !== null && rate < o.low) reasons.push('low');
      if (here.length && streak >= o.streak) reasons.push('streak');
      return {child, worked: here.length, came, rate, prevWorked: before.length, prevCame, prevRate, change, streak, lastCame, ill: count('Болезнь'), asked: count('По заявлению'), noReason: count('Нет причины'), reasons};
    })
    .sort((a, b) => (b.reasons.length ? 1 : 0) - (a.reasons.length ? 1 : 0) || (a.change ?? 0) - (b.change ?? 0) || (a.rate ?? 101) - (b.rate ?? 101) || b.streak - a.streak);
  return {worked, prevWorked, prevFrom, prevTo, rows};
}
