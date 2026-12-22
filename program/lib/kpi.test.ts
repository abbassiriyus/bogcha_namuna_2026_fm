import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty, reduce, type Row, type State} from './model.ts';
import {roleViewer} from './roles.ts';
import {AccessDenied, applyAction, visibleState} from './role-state.ts';
import {KPI_ROLES, groupAttendance, kpiCard, kpiCards, kpiScore, teachersWithoutCard} from './kpi.ts';

let n = 0;
const run = (s: State, type: string, payload: Row) => reduce(s, {id: 'kpi-test-' + ++n, type, payload}, 'owner');
const month = new Date().toISOString().slice(0, 7);
function garden() {
  let s = empty();
  s.groups = [{id: 'g1', name: 'Karamelki 1', age: '3–4', capacity: 10, teacher: 'Уразбекова Азиза'}, {id: 'g2', name: 'Умняшки', age: '4–5', capacity: 10, teacher: 'Абдумуминова Айжан'}];
  s.children = ['a', 'b', 'c', 'd'].map((id, i) => ({id, name: 'Bola ' + id, groupId: i < 3 ? 'g1' : 'g2', status: 'Посещает', start: month + '-01', fee: 2800000, discount: 0, plan: 'Месячный', birth: '2022-01-01'}));
  s = run(s, 'save', {entity: 'staff', row: {id: 't1', name: 'Уразбекова  азиза', role: 'Воспитатель', salary: 0, schedule: '08:00–18:00', status: 'Работает'}});
  s = run(s, 'save', {entity: 'staff', row: {id: 'm1', name: 'Qamrov menejeri', role: 'Менеджер', salary: 0, schedule: '09:00–18:00', status: 'Работает'}});
  s = run(s, 'save', {entity: 'staff', row: {id: 'b1', name: 'Shaxlo opa', role: 'Бухгалтер', salary: 0, status: 'Работает'}});
  // two working days in g1: a, b, c — 5 of 6 present; g2 — d present once of one day
  const mark = (childId: string, d: string, status: string) => s.attendance.push({childId, date: month + '-' + d, status});
  mark('a', '01', 'Присутствует'); mark('b', '01', 'Присутствует'); mark('c', '01', 'Болезнь');
  mark('a', '02', 'Присутствует'); mark('b', '02', 'Присутствует'); mark('c', '02', 'Присутствует');
  mark('d', '01', 'Присутствует');
  return s;
}

test('every position of the file has its weights adding to 100', () => {
  assert.deepEqual(KPI_ROLES.map(r => r.name), ['Воспитатель', 'Помощник воспитателя', 'Администратор / менеджер', 'Повар', 'Тех. персонал']);
  for (const r of KPI_ROLES) assert.equal(r.items.reduce((v, i) => v + i.weight, 0), 100, r.name);
  assert.equal(KPI_ROLES.reduce((v, r) => v + r.items.length, 0), 26);
});

test('the score of an indicator follows the goal', () => {
  const [attendance, parents, , safety] = KPI_ROLES[0].items;
  assert.equal(kpiScore(attendance, 85), 100);
  assert.equal(kpiScore(attendance, 95), 100);
  assert.equal(kpiScore(attendance, 80), 94.1);
  assert.equal(kpiScore(parents, 4.5), 100);
  assert.equal(kpiScore(parents, 4.2), 93.3);
  assert.equal(kpiScore(safety, 0), 100);
  assert.equal(kpiScore(safety, 1), 50);
  assert.equal(kpiScore(safety, 3), 0);
  const usage = KPI_ROLES[3].items.find(i => i.key === 'usage')!;
  assert.equal(kpiScore(usage, 97), 100);
  assert.equal(kpiScore(usage, 110), 50);
  assert.equal(kpiScore(usage, 130), 0);
});

test('a teacher is found by the group she is written on, and her group attendance is counted', () => {
  const s = garden();
  assert.deepEqual(groupAttendance(s, ['g1'], month), {present: 5, possible: 6, children: 3, days: 2, rate: 83.3});
  const c = kpiCard(s, s.staff.find(x => x.id === 't1')!, month)!;
  assert.deepEqual(c.groups.map(g => g.id), ['g1']);
  const a = c.lines.find(l => l.item.key === 'attendance')!;
  assert.equal(a.value, 83.3); assert.equal(a.score, 98); assert.equal(a.points, 19.6);
  // only the counted indicator is filled: the score is counted from it alone
  assert.equal(c.filled, 1); assert.equal(c.total, 98);
  assert.equal(kpiCard(s, s.staff.find(x => x.id === 'b1')!, month), null, 'an accountant has no KPI in the file');
  assert.deepEqual(teachersWithoutCard(s).map(g => g.id), ['g2']);
  assert.deepEqual(kpiCards(s, month).map(c => c.staff.id), ['t1', 'm1']);
});

test('the head types the rest; a typed figure replaces the counted one, an empty one brings it back', () => {
  let s = garden();
  s = run(s, 'kpi', {month, staffId: 't1', key: 'parents', value: 4.7});
  s = run(s, 'kpi', {month, staffId: 't1', key: 'lessons', value: '90'});
  s = run(s, 'kpi', {month, staffId: 't1', key: 'safety', value: 0});
  s = run(s, 'kpi', {month, staffId: 't1', key: 'retention', value: 1});
  s = run(s, 'kpi', {month, staffId: 't1', key: 'discipline', value: 0});
  let c = kpiCard(s, s.staff.find(x => x.id === 't1')!, month)!;
  // 98·20 + 100·20 + 90·20 + 100·20 + 100·10 + 50·10 = 9260 → 92.6
  assert.equal(c.filled, 6); assert.equal(c.total, 92.6);
  s = run(s, 'kpi', {month, staffId: 't1', key: 'attendance', value: 70});
  assert.equal(kpiCard(s, s.staff.find(x => x.id === 't1')!, month)!.lines[0].value, 70);
  s = run(s, 'kpi', {month, staffId: 't1', key: 'attendance', value: null});
  c = kpiCard(s, s.staff.find(x => x.id === 't1')!, month)!;
  assert.equal(c.lines[0].value, 83.3);
  assert.equal(s.kpi![month].t1.attendance, undefined);
  assert.throws(() => run(s, 'kpi', {month, staffId: 't1', key: 'parents', value: 6}), /от 0 до 5/);
  assert.throws(() => run(s, 'kpi', {month, staffId: 't1', key: 'fill', value: 50}), /Показатель не найден/);
  assert.throws(() => run(s, 'kpi', {month, staffId: 'b1', key: 'safety', value: 0}), /Показатель не найден/);
  assert.throws(() => run(s, 'kpi', {month: '2999-01', staffId: 't1', key: 'safety', value: 0}), /месяц/);
});

test('lateness from «Приход и уход» is the discipline, the cameras add to it', () => {
  let s = garden();
  const d = (day: string, time: string) => { s = run(s, 'staffTime', {date: month + '-' + day, staffId: 't1', in: time, out: '', status: ''}); };
  d('01', '08:20'); d('02', '07:55');
  let line = kpiCard(s, s.staff.find(x => x.id === 't1')!, month)!.lines.find(l => l.item.key === 'discipline')!;
  assert.equal(line.counted, 1); assert.equal(line.value, 1); assert.equal(line.score, 50);
  s = run(s, 'kpi', {month, staffId: 't1', key: 'discipline', value: 1});
  line = kpiCard(s, s.staff.find(x => x.id === 't1')!, month)!.lines.find(l => l.item.key === 'discipline')!;
  assert.equal(line.value, 2); assert.equal(line.score, 0);
});

test('the manager: how full the kindergarten is and the CRM conversion are counted', () => {
  const s = garden();
  s.crm = {leads: [{id: 'l1', stage: 'won', created: month + '-03T10:00'}, {id: 'l2', stage: 'fresh', created: month + '-04T10:00'}, {id: 'l3', stage: 'lost', created: month + '-05T10:00'}, {id: 'l4', stage: 'won', created: '2020-01-01T10:00'}]} as unknown as State['crm'];
  const c = kpiCard(s, s.staff.find(x => x.id === 'm1')!, month)!;
  assert.equal(c.lines.find(l => l.item.key === 'fill')!.value, 20);
  assert.equal(c.lines.find(l => l.item.key === 'conversion')!.value, 33.3);
});

test('only those who edit the staff section type KPI figures, and they reach those who read it', () => {
  const s = garden();
  s.access = {roles: [{id: 'nurse', name: 'Hamshira', rights: {health: 'edit'}}, {id: 'kassa', name: 'Kassir', rights: {cash: 'edit', staff: 'edit'}}], members: []};
  const nurse = roleViewer({id: 'nurse', name: 'Hamshira', rights: {health: 'edit'}}, 'Hamshira');
  const cashier = roleViewer({id: 'kassa', name: 'Kassir', rights: {cash: 'edit', staff: 'edit'}}, 'Shaxlo opa', 'b1');
  assert.throws(() => applyAction(s, nurse, {id: 'kpi-act-1', type: 'kpi', payload: {month, staffId: 't1', key: 'safety', value: 0}}, 'n@x', 'admin@x'), AccessDenied);
  const after = applyAction(s, cashier, {id: 'kpi-act-2', type: 'kpi', payload: {month, staffId: 't1', key: 'safety', value: 0}}, 'sh@x', 'admin@x');
  assert.equal(visibleState(after, cashier).kpi?.[month]?.t1?.safety, 0);
  assert.equal(visibleState(after, nurse).kpi, undefined);
});
