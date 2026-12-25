import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty, type Row, type State} from './model.ts';
import {childUsage} from './usage.ts';
import {costOf, marginFacts, marginReport, profitOf, shareOf, NO_GROUP} from './margin.ts';
import {mayOpen, roleViewer} from './roles.ts';
import {demoWithRoles, visibleState} from './role-state.ts';

// December 2026: the 1st is a Tuesday; 23 working days from Monday to Friday
function nursery(): State {
  const s = empty();
  s.groups.push({id: 'a', name: 'A', teacher: 'Teacher A'}, {id: 'b', name: 'B', teacher: 'Teacher B'});
  const child = (id: string, groupId: string, extra: Row = {}) => s.children.push({id, name: id, plan: 'Месячный', fee: 2500000, discount: 0, start: '2026-12-01', status: 'Посещает', groupId, ...extra});
  child('a1', 'a'); child('a2', 'a'); child('a3', 'a'); child('b1', 'b');
  s.staff.push({id: 'ta', name: 'Teacher A', salary: 4600000, status: 'Работает'}, {id: 'tb', name: 'Other name', groupId: 'b', salary: 2300000, status: 'Работает'}, {id: 'cook', name: 'Cook', salary: 2300000, status: 'Работает'});
  s.products.push({id: 'potato', name: 'Картошка', unit: 'кг', store: 'food'}, {id: 'soap', name: 'Мыло', unit: 'шт', store: 'household'});
  return s;
}
const came = (s: State, date: string, ...ids: string[]) => ids.forEach(childId => s.attendance.push({childId, date, status: 'Присутствует'}));
const workdays = (from = 1, to = 31) => Array.from({length: to - from + 1}, (_, i) => '2026-12-' + String(from + i).padStart(2, '0')).filter(d => ![0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay()));
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} ≠ ${b}`);

test('a day: income by who came, food by who ate, the teacher to the own group, the rest shared', () => {
  const s = nursery();
  for (const d of workdays()) came(s, d, 'a1', 'a2', 'a3', 'b1');
  s.stock.push({id: 'm1', productId: 'potato', kind: 'out', qty: 10, price: 6000, date: '2026-12-07'}, {id: 'm2', productId: 'soap', kind: 'out', qty: 2, price: 10000, date: '2026-12-07'});
  s.ledger.push({id: 'e1', type: 'expense', category: 'Аренда', amount: 23000000, date: '2026-12-03', void: false}, {id: 'e2', type: 'expense', category: 'Интернет', amount: 460000, date: '2026-12-20', void: false});
  s.ledger.push({id: 'p1', type: 'payment', childId: 'b1', amount: 2500000, date: '2026-12-07', void: false});
  const r = marginReport(marginFacts(s), '2026-12-07', '2026-12-07'), a = r.groups.find(g => g.id === 'a')!.cell, b = r.groups.find(g => g.id === 'b')!.cell;
  assert.equal(a.kids, 3); assert.equal(b.kids, 1);
  assert.equal(a.income, 300000); assert.equal(b.income, 100000);
  near(a.food, 45000); near(b.food, 15000); near(a.house, 15000); near(b.house, 5000);
  // 23 working days: the teachers 200 000 and 100 000 a day, the cook 100 000 shared 3 : 1
  near(a.pay, 200000 + 75000); near(b.pay, 100000 + 25000);
  near(a.other, (1000000 + 20000) * 0.75); near(b.other, (1000000 + 20000) * 0.25);
  assert.equal(b.paid, 2500000); assert.equal(a.paid, 0);
  near(r.total.income - costOf(r.total), profitOf(a) + profitOf(b));
  assert.deepEqual(r.days[0].eaten.map(e => [e.name, e.qty, e.unit, e.sum]), [['Картошка', 10, 'кг', 60000], ['Мыло', 2, 'шт', 20000]]);
  assert.deepEqual(r.kinds.map(k => k.kind), ['Аренда', 'Зарплата', 'Продукты', 'Хозтовары', 'Интернет']);
  assert.equal(r.notes[0].paySource, 'plan');
  assert.ok(shareOf(a)! < 0 && shareOf(blankless()) === null);
});
const blankless = () => ({kids: 0, eat: 0, income: 0, paid: 0, food: 0, house: 0, pay: 0, other: 0});

test('a month adds up: income as «по посещениям», every expense of the month once', () => {
  const s = nursery();
  for (const d of workdays()) came(s, d, 'a1', 'b1');
  for (const d of workdays(1, 10)) came(s, d, 'a2');
  s.tuition = {'2026-12:a2': {monthDiscount: 500000}} as unknown as State['tuition'];
  s.ledger.push({id: 'e1', type: 'expense', category: 'Коммунальные услуги', amount: 1150000, date: '2026-12-15', void: false}, {id: 'x', type: 'expense', category: 'Аренда', amount: 9, date: '2026-12-15', void: true});
  s.ledger.push({id: 's1', type: 'salary', staffId: 'ta', amount: 5000000, date: '2026-12-01', void: false}, {id: 's2', type: 'salarypay', staffId: 'ta', amount: 1, date: '2026-12-09', void: false});
  const r = marginReport(marginFacts(s), '2026-12-01', '2026-12-31');
  const usage = ['a1', 'a2', 'b1'].reduce((sum, id) => sum + childUsage(s, s.children.find(c => c.id === id)!, '2026-12').monthCost, 0);
  assert.equal(r.total.income, usage);
  near(r.total.other, 1150000); near(r.total.pay, 5000000);
  near(r.groups.find(g => g.id === 'a')!.cell.pay, 5000000);
  assert.equal(r.notes[0].paySource, 'accrued');
  assert.equal(r.days.filter(d => d.working).length, 23);
  near(r.days.reduce((sum, d) => sum + profitOf(d.total), 0), profitOf(r.total));
});

test('a month without write-offs takes the purchases; with write-offs the purchases are not counted twice', () => {
  const s = nursery();
  for (const d of workdays()) came(s, d, 'a1', 'b1');
  s.ledger.push({id: 'e1', type: 'expense', category: 'Продукты', amount: 4600000, date: '2026-12-02', void: false});
  let r = marginReport(marginFacts(s), '2026-12-01', '2026-12-31');
  near(r.total.food, 4600000); assert.equal(r.notes[0].boughtFood, true);
  near(r.groups[0].cell.food, 2300000);
  s.stock.push({id: 'm1', productId: 'potato', kind: 'in', qty: 100, price: 6000, date: '2026-12-02'}, {id: 'm2', productId: 'potato', kind: 'out', qty: 10, price: 6000, sum: 61000, date: '2026-12-08'});
  r = marginReport(marginFacts(s), '2026-12-01', '2026-12-31');
  near(r.total.food, 61000); assert.equal(r.notes[0].boughtFood, false);
});

test('a trial day eats and brings nothing; a child without a group is a line of its own; one group can be looked at alone', () => {
  const s = nursery();
  s.children.push({id: 'n', name: 'n', plan: 'За день', fee: 100000, discount: 0, start: '2026-12-01', status: 'Посещает', groupId: 'gone'});
  came(s, '2026-12-08', 'a1', 'n');
  s.attendance.push({childId: 'b1', date: '2026-12-08', status: 'Пробный день'}, {childId: 'a2', date: '2026-12-08', status: 'Болезнь'});
  s.stock.push({id: 'm', productId: 'potato', kind: 'out', qty: 5, price: 6000, date: '2026-12-08'});
  const f = marginFacts(s), r = marginReport(f, '2026-12-08', '2026-12-08');
  const cell = (id: string) => r.groups.find(g => g.id === id)!.cell;
  assert.equal(cell('b').kids, 0); assert.equal(cell('b').eat, 1); assert.equal(cell('b').income, 0); near(cell('b').food, 10000);
  assert.equal(cell(NO_GROUP).income, 100000); near(cell(NO_GROUP).food, 10000);
  assert.equal(r.total.income, 200000);
  const one = marginReport(f, '2026-12-08', '2026-12-08', 'a');
  assert.deepEqual(one.groups.map(g => g.id), ['a']); near(one.total.food, 10000); assert.equal(one.total.income, 100000);
  near(one.kinds.find(k => k.kind === 'Продукты')!.sum, 10000);
});

test('dividends are not a cost; the owner chooses which kinds of expenses enter the margin', () => {
  const s = nursery();
  for (const d of workdays()) came(s, d, 'a1');
  s.ledger.push({id: 'e1', type: 'expense', category: 'Дивидент', amount: 23000000, date: '2026-12-01', void: false}, {id: 'e2', type: 'expense', category: 'Аренда', amount: 2300000, date: '2026-12-01', void: false});
  let r = marginReport(marginFacts(s), '2026-12-01', '2026-12-31');
  near(r.total.other, 2300000); assert.deepEqual(r.skipped.map(k => [k.kind, Math.round(k.sum)]), [['Дивидент', 23000000]]);
  s.settings.marginSkip = ['Аренда'];
  r = marginReport(marginFacts(s), '2026-12-01', '2026-12-31');
  near(r.total.other, 23000000); assert.deepEqual(r.skipped.map(k => k.kind), ['Аренда']);
  s.settings.marginSkip = [];
  near(marginReport(marginFacts(s), '2026-12-01', '2026-12-31').total.other, 25300000);
});

test('a day off has no share of the month; the facts hold no names of children', () => {
  const s = nursery();
  for (const d of workdays()) came(s, d, 'a1');
  s.ledger.push({id: 'e', type: 'expense', category: 'Аренда', amount: 2300000, date: '2026-12-01', void: false});
  const f = marginFacts(s), r = marginReport(f, '2026-12-05', '2026-12-06');
  assert.deepEqual(f.weekdays, [1, 2, 3, 4, 5]);
  assert.equal(costOf(r.total), 0); assert.equal(r.days.every(d => !d.working), true);
  assert.equal(JSON.stringify(f).includes('a1'), false);
});

test('the right «Маржа» gives the sums of the groups and nothing else: no children, no accounts, no salaries', () => {
  const s = demoWithRoles(), viewer = roleViewer({id: 'r', name: 'Role', rights: {margin: 'view'}}, 'Somebody');
  assert.ok(mayOpen(viewer, 'margin')); assert.equal(mayOpen(viewer, 'reports'), false); assert.equal(mayOpen(viewer, 'finance'), false);
  const seen = visibleState(s, viewer);
  assert.ok(seen.margin); assert.deepEqual(seen.groups.map(g => Object.keys(g).sort()), s.groups.map(() => ['id', 'name']));
  assert.equal(seen.children.length, 0); assert.equal(seen.ledger.length, 0); assert.equal(seen.staff.length, 0); assert.equal(seen.stock.length, 0);
  const month = s.attendance[0].date.slice(0, 7), mine = marginReport(seen.margin!, month + '-01', month + '-28'), owners = marginReport(marginFacts(s), month + '-01', month + '-28');
  assert.ok(owners.total.income > 0); assert.deepEqual(mine.total, owners.total);
  assert.equal(visibleState(s, roleViewer({id: 'r', name: 'Role', rights: {attendance: 'view'}}, 'Somebody')).margin, undefined);
});
