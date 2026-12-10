// The staff time sheet: when each employee came and left, and for a period the days worked, hours, lateness and days off.
import type {Row, State} from './model.ts';

export const minutesOf = (time: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(time || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
// The start of the working day from the card's schedule ("08:00–18:00", "8:00-17:00").
export function scheduleStart(schedule: unknown) {
  const m = /(\d{1,2}):(\d{2})/.exec(String(schedule ?? ''));
  return m ? m[1].padStart(2, '0') + ':' + m[2] : '';
}
export function workedMinutes(day: Row | undefined) {
  if (!day?.in || !day?.out) return 0;
  return Math.max(0, minutesOf(day.out) - minutesOf(day.in));
}
export function lateMinutes(day: Row | undefined, staff: Row | undefined) {
  const start = scheduleStart(staff?.schedule);
  if (!day?.in || !start) return 0;
  return Math.max(0, minutesOf(day.in) - minutesOf(start));
}
export const hoursText = (minutes: number) => minutes ? Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') : '';

export type StaffPeriod = {
  staff: Row; came: number; late: number; lateMinutes: number; minutes: number;
  ill: number; leave: number; off: number; absent: number; dayOff: number; days: Row[];
};
export function staffTimesheet(s: State, from: string, to: string): StaffPeriod[] {
  const inside = (s.staffTimes ?? []).filter(d => d.date >= from && d.date <= to);
  return s.staff
    .filter(x => x.status === 'Работает' || inside.some(d => d.staffId === x.id))
    .map(staff => {
      const days = inside.filter(d => d.staffId === staff.id).sort((a, b) => a.date < b.date ? -1 : 1);
      const count = (status: string) => days.filter(d => d.status === status).length;
      const came = days.filter(d => d.status === 'Пришёл');
      const lates = came.map(d => lateMinutes(d, staff)).filter(m => m > 0);
      return {
        staff, days, came: came.length, late: lates.length, lateMinutes: lates.reduce((a, b) => a + b, 0),
        minutes: came.reduce((v, d) => v + workedMinutes(d), 0),
        ill: count('Болеет'), leave: count('Отпуск'), off: count('Отгул'), absent: count('Не пришёл'), dayOff: count('Выходной'),
      };
    })
    .sort((a, b) => String(a.staff.name).localeCompare(String(b.staff.name), 'ru'));
}
