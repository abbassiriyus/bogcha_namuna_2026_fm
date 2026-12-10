import type { AttendanceStatus, Row, State } from './model';

import {calendarRows} from './crm-data.ts';
export const calendarMonths=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
export const registerWeekdays=['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
type Reason = 'present' | 'trial' | 'sick' | 'leave' | 'unexplained';
export const markKey = {
  'Присутствует': { tone: 'present', ru: 'П', uz: 'K' },
  'Пробный день': { tone: 'trial', ru: 'ПР', uz: 'SK' },
  'Болезнь': { tone: 'sick', ru: 'Б', uz: 'KS' },
  'По заявлению': { tone: 'leave', ru: 'З', uz: 'A' },
  'Нет причины': { tone: 'unexplained', ru: 'Н', uz: 'S' },
  'Не отмечен': { tone: 'blank', ru: '·', uz: '·' },
} as const satisfies Record<AttendanceStatus, {tone: Reason | 'blank'; ru: string; uz: string}>;

export function shiftRegisterMonth(month: string, offset: number) {
  const first = new Date(month + '-01T12:00:00Z');
  first.setUTCMonth(first.getUTCMonth() + offset);
  const year = first.getUTCFullYear();
  return year >= 1 && year <= 9999 ? first.toISOString().slice(0, 7) : month;
}

function calendarDays(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
  const last = new Date(month + '-01T12:00:00Z');
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return Array.from({length: last.getUTCDate()}, (_, i) => {
    const number = i + 1, iso = month + '-' + String(number).padStart(2, '0');
    const date = new Date(iso + 'T12:00:00Z'), weekday = date.getUTCDay();
    return {iso, number, date, weekend: weekday === 0 || weekday === 6};
  });
}

function totals() {
  return {present: 0, trial: 0, absent: 0, sick: 0, leave: 0, unexplained: 0};
}
export function buildAttendanceRegister(state: State, month: string, groupId: string, today: string) {
  const days = calendarDays(month);
  const locked = state.closed.includes(month);
  const marks = new Map<string, Map<string, AttendanceStatus>>();
  const times = new Map<string, string>();
  const groups = new Map(state.groups.map(group => [group.id, group.name as string]));
  const roster=calendarRows(state,month);
  for (const mark of roster.attendance) {
    if (!mark.date.startsWith(month + '-') || !Object.hasOwn(markKey, mark.status)) continue;
    const childMarks = marks.get(mark.childId) ?? new Map<string, AttendanceStatus>();
    childMarks.set(mark.date, mark.status);
    if (mark.arrived || mark.left) times.set(mark.childId + '/' + mark.date, (mark.arrived ?? '…') + '–' + (mark.left ?? '…'));
    marks.set(mark.childId, childMarks);
  }
  const lastDay = days.at(-1)?.iso ?? '';
  const allTotals = totals(), presentByDay = days.map(() => 0);
  const rows = roster.children.filter(child => {
    if (groupId && child.groupId !== groupId) return false;
    return Object.keys(child.trialDays??{}).length>0 || marks.has(child.id) || (child.status === 'Посещает' && child.start <= lastDay);
  }).map((child: Row) => {
    const childMarks = marks.get(child.id), counts = totals();
    const cells = days.map((day, index) => {
      const status = childMarks?.get(day.iso) ?? 'Не отмечен';
      const kind = markKey[status].tone;
      const trialOnly=Boolean(child.trialDays?.[day.iso]);
      const eligible = day.iso <= today && (trialOnly || (day.iso >= child.start && (child.status === 'Посещает' || kind !== 'blank')));
      if (kind === 'present' || kind === 'trial') {
        counts.present++;
        allTotals.present++;
        presentByDay[index]++;
        if (kind === 'trial') { counts.trial++; allTotals.trial++; }
      } else if (kind !== 'blank') {
        counts[kind]++;
        allTotals[kind]++;
        counts.absent++;
        allTotals.absent++;
      }
      return {status, eligible, trialOnly, editable: eligible && !locked, times: times.get(child.id + '/' + day.iso) ?? ''};
    });
    return {child, groupName: groups.get(child.groupId) ?? '—', counts, cells};
  });
  return {month, today, days, rows, totals: allTotals, presentByDay, locked};
}
export type AttendanceRegisterData = ReturnType<typeof buildAttendanceRegister>;

export function registerExportRows(sheet: AttendanceRegisterData, tr: (text: string) => string) {
  const summaryColumns = ['Дней присутствия', 'Из них пробных', 'Дней отсутствия', 'Болезнь', 'По заявлению', 'Нет причины'];
  const values = (count: ReturnType<typeof totals>) => [count.present, count.trial, count.absent, count.sick, count.leave, count.unexplained];
  return [
    [tr('Ребёнок'), tr('Группа'), ...sheet.days.map(day => day.iso), ...summaryColumns.map(tr)],
    ...sheet.rows.map(row => [
      row.child.name, row.groupName,
      ...row.cells.map(cell => cell.eligible || cell.status !== 'Не отмечен' ? tr(cell.status) : ''),
      ...values(row.counts),
    ]),
    [tr('Присутствовали по дням'), '', ...sheet.presentByDay.map((n, i) => sheet.days[i].iso > sheet.today ? '' : n), ...values(sheet.totals)],
  ];
}
