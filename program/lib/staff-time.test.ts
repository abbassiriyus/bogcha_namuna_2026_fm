import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty, reduce, type Row, type State} from './model.ts';
import {roleViewer} from './roles.ts';
import {AccessDenied, applyAction, visibleState} from './role-state.ts';
import {lateMinutes, scheduleStart, staffTimesheet} from './staff-time.ts';

let n = 0;
const run = (s: State, type: string, payload: Row) => reduce(s, {id: 'staff-time-' + ++n, type, payload}, 'owner');
function team() {
  let s = empty();
  s = run(s, 'save', {entity: 'staff', row: {id: 't1', name: 'Tarbiyachi', role: 'Воспитатель', salary: 4000000, schedule: '08:00–18:00', status: 'Работает'}});
  s = run(s, 'save', {entity: 'staff', row: {id: 't2', name: 'Oshpaz', role: 'Повар', salary: 3000000, schedule: '7:30-16:00', status: 'Работает'}});
  s = run(s, 'save', {entity: 'staff', row: {id: 'sh', name: 'Shaxlo opa', role: 'Бухгалтер', salary: 3000000, schedule: '', status: 'Работает'}});
  s.access = {roles: [{id: 'kassa', name: 'Kassir', rights: {cash: 'edit', staff: 'edit'}}], members: [{staffId: 'sh', email: 'shaxlo@x', roleId: 'kassa'}]};
  return s;
}
const cashier = roleViewer({id: 'kassa', name: 'Kassir', rights: {cash: 'edit', staff: 'edit'}}, 'Shaxlo opa', 'sh');
const day = (s: State, date: string, staffId: string, fields: Row) => applyAction(s, cashier, {id: 'st-' + date + staffId + ++n, type: 'staffTime', payload: {date, staffId, ...fields}}, 'shaxlo@x', 'admin@x');

test('Shaxlo opa writes when each employee came and left; a day is one record and can be emptied', () => {
  let s = team();
  s = day(s, '2026-12-01', 't1', {in: '08:12', out: '', status: ''});
  s = day(s, '2026-12-01', 't1', {in: '08:12', out: '18:05', status: ''});
  assert.equal(s.staffTimes!.length, 1);
  assert.deepEqual({...s.staffTimes![0], id: undefined}, {id: undefined, date: '2026-12-01', staffId: 't1', status: 'Пришёл', in: '08:12', out: '18:05', by: 'shaxlo@x'});
  s = day(s, '2026-12-01', 't2', {status: 'Болеет'});
  s = day(s, '2026-12-01', 't2', {status: '', in: '', out: ''});
  assert.equal(s.staffTimes!.length, 1);
  assert.throws(() => day(s, '2026-12-02', 't1', {in: '18:00', out: '08:00'}), /раньше/);
  assert.throws(() => day(s, '2026-12-02', 't1', {in: '25:00'}), /время/);
  assert.throws(() => day(s, '2026-12-02', 't1', {status: 'Гулял'}), /статус/);
  assert.throws(() => day(s, '2099-01-01', 't1', {in: '08:00'}), /будущие/);
  // she sees the staff and their days
  const seen = visibleState(s, cashier);
  assert.equal(seen.staff.length, 3);
  assert.equal(seen.staffTimes!.length, 1);
});

test('without the staff right nobody writes or sees the days', () => {
  const s = day(team(), '2026-12-01', 't1', {in: '08:00'});
  const nurse = roleViewer({id: 'h', name: 'Hamshira', rights: {health: 'edit'}}, 'Hamshira', 't2');
  assert.throws(() => applyAction(s, nurse, {id: 'st-nurse-1', type: 'staffTime', payload: {date: '2026-12-01', staffId: 't1', in: '08:00'}}, 'h@x', 'admin@x'), AccessDenied);
  assert.equal(visibleState(s, nurse).staffTimes, undefined);
});

test('the time sheet: days, hours, lateness from the schedule, and days off by kind', () => {
  let s = team();
  s = day(s, '2026-12-01', 't1', {in: '08:00', out: '18:00'});
  s = day(s, '2026-12-02', 't1', {in: '08:20', out: '18:00'});
  s = day(s, '2026-12-03', 't1', {status: 'Болеет'});
  s = day(s, '2026-12-04', 't1', {status: 'Не пришёл'});
  s = day(s, '2026-12-01', 't2', {in: '07:45', out: '16:00'});
  s = day(s, '2026-11-30', 't2', {in: '07:30', out: '16:00'});
  const sheet = staffTimesheet(s, '2026-12-01', '2026-12-31');
  const t1 = sheet.find(p => p.staff.id === 't1')!, t2 = sheet.find(p => p.staff.id === 't2')!;
  assert.deepEqual([t1.came, t1.late, t1.lateMinutes, t1.minutes, t1.ill, t1.absent], [2, 1, 20, 1180, 1, 1]);
  assert.deepEqual([t2.came, t2.late, t2.lateMinutes, t2.minutes], [1, 1, 15, 495]);
  assert.equal(scheduleStart('7:30-16:00'), '07:30');
  assert.equal(lateMinutes({in: '09:00'}, {schedule: ''}), 0);
});

test('a bonus is a salary line of its own and adds to what is to be paid', () => {
  let s = team();
  s = applyAction(s, cashier, {id: 'bonus-1-x', type: 'ledger', payload: {type: 'salary', staffId: 't1', amount: 500000, date: '2026-12-05', method: '', category: 'Бонус', note: 'Yaxshi ish uchun'}}, 'shaxlo@x', 'admin@x');
  s = applyAction(s, cashier, {id: 'payroll-x', type: 'payroll', payload: {month: '2026-12'}}, 'shaxlo@x', 'admin@x');
  s = applyAction(s, cashier, {id: 'salarypay-1', type: 'ledger', payload: {type: 'salarypay', staffId: 't1', amount: 4500000, date: '2026-12-10', method: 'Наличные', category: 'Зарплата', note: ''}}, 'shaxlo@x', 'admin@x');
  const owed = s.ledger.filter(l => l.staffId === 't1' && !l.void).reduce((v, l) => v + (l.type === 'salary' ? l.amount : l.type === 'salarypay' ? -l.amount : 0), 0);
  assert.equal(owed, 0);
  assert.equal(s.ledger.find(l => l.category === 'Бонус')!.by, 'shaxlo@x');
});
