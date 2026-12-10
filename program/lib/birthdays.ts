import type { Row, State } from './model.ts';

// Birthdays of children who attend and of staff who work, from today on for `days` days (today included).
// A birthday on 29 February is kept on 28 February in a year without that day.
export const BIRTHDAY_NOTICE_DAYS = 3;
export type Birthday = { kind: 'child' | 'staff'; row: Row; date: string; inDays: number; age: number };

const valid = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const dayNumber = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
function onYear(birth: string, year: number) {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const md = birth.slice(5) === '02-29' && !leap ? '02-28' : birth.slice(5);
  return `${year}-${md}`;
}
export function nextBirthday(birth: string, today: string) {
  const year = +today.slice(0, 4);
  const date = onYear(birth, year) >= today ? onYear(birth, year) : onYear(birth, year + 1);
  return { date, inDays: dayNumber(date) - dayNumber(today), age: +date.slice(0, 4) - +birth.slice(0, 4) };
}
export function upcomingBirthdays(s: State, today: string, days = BIRTHDAY_NOTICE_DAYS): Birthday[] {
  const people: [Birthday['kind'], Row][] = [
    ...s.children.filter(c => c.status === 'Посещает').map(c => ['child', c] as [Birthday['kind'], Row]),
    ...s.staff.filter(x => x.status === 'Работает').map(x => ['staff', x] as [Birthday['kind'], Row]),
  ];
  return people.filter(([, row]) => valid(row.birth) && row.birth <= today)
    .map(([kind, row]) => ({ kind, row, ...nextBirthday(row.birth, today) }))
    .filter(b => b.inDays <= days)
    .sort((a, b) => a.inDays - b.inDays || String(a.row.name).localeCompare(String(b.row.name)));
}
