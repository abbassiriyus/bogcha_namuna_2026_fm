import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty, reduce, type Row, type State} from './model.ts';
import {monthToDate, monthlyRevenue, revenueForecast} from './forecast.ts';

let n = 0;
const run = (s: State, type: string, payload: Row) => reduce(s, {id: 'forecast-test-' + ++n, type, payload}, 'owner');
// school days (Monday to Saturday) of a month, the first `count`
const days = (month: string, count: number) => {
  const out: string[] = [];
  for (let d = 1; out.length < count; d++) { const day = month + '-' + String(d).padStart(2, '0'); if (new Date(day + 'T12:00:00Z').getUTCDay() !== 0) out.push(day); }
  return out;
};
function garden() {
  let s = empty();
  s.groups.push({id: 'g', name: 'G', capacity: 20});
  s = run(s, 'billing', {mode: 'days'});
  for (const id of ['a', 'b']) s = run(s, 'save', {entity: 'children', row: {id, name: id.toUpperCase(), birth: '2023-01-01', start: '2026-10-01', groupId: 'g', status: 'Посещает', plan: 'Месячный', fee: 2500000, discount: 0}});
  const come = (id: string, month: string, count: number) => { for (const d of days(month, count)) s = run(s, 'attendance', {date: d, children: [id], status: 'Присутствует'}); };
  const pay = (id: string, amount: number, date: string) => { s = run(s, 'ledger', {type: 'payment', childId: id, amount, date, method: 'Наличные', category: 'Обучение', note: ''}); };
  come('a', '2026-10', 20); come('b', '2026-10', 25);
  pay('a', 2000000, '2026-10-05'); pay('b', 2000000, '2026-10-06');
  come('a', '2026-11', 25); come('b', '2026-11', 20);
  pay('a', 2500000, '2026-11-05'); pay('b', 2500000, '2026-11-20');
  come('a', '2026-12', 5); come('b', '2026-12', 5);
  pay('a', 1000000, '2026-12-02');
  // an opening debt is not revenue of any month
  s = run(s, 'ledger', {type: 'charge', childId: 'b', amount: 300000, date: '2026-12-01', method: '', category: 'Начальный остаток', note: 'Начальный остаток: долг'});
  return s;
}

test('months: charged by attendance, received, change and how much of the charges was paid', () => {
  const m = monthlyRevenue(garden(), '2026-12-10');
  assert.deepEqual(m.map(x => [x.month, x.charged, x.received, x.change, x.collected, x.current]), [
    ['2026-10', 4500000, 4000000, null, 88.9, false],
    ['2026-11', 4500000, 5000000, 25, 111.1, false],
    ['2026-12', 1000000, 1000000, null, 100, true],
  ]);
});

test('this month so far against the same days of last month', () => {
  const d = monthToDate(garden(), '2026-12-10');
  assert.deepEqual([d.now, d.before, d.change, d.lastWhole], [1000000, 2500000, -60, 5000000]);
  assert.equal(d.thisDays.length, 31);
  assert.equal(d.thisDays[9], 1000000);
  assert.equal(d.thisDays[10], null);
  assert.equal(d.lastDaysRun[29], 5000000);
});

test('forecast: what this month can still bring and what next month may bring', () => {
  const f = revenueForecast(garden(), '2026-12-10');
  assert.equal(f.rate, 1);                 // 9 000 000 paid of 9 000 000 charged in October and November
  assert.equal(Math.round(f.share * 100), 90);
  assert.equal(f.come, 1);                 // marked days in October and November were all come
  // as usual (every day) 24 days = 2 400 000 each; A has paid 1 000 000 of it, B nothing; B's opening debt is an old debt
  assert.deepEqual([f.thisDue, f.oldDebts, f.thisDebts], [3800000, 300000, 4100000]);
  assert.deepEqual([f.thisReceived, f.thisPossible, f.thisLikely, f.thisChange], [1000000, 5100000, 4800000, -4]);
  assert.deepEqual([f.nextCharges, f.nextPossible, f.nextLikely, f.nextChange], [4500000, 4500000, 4500000, -6.2]);
  assert.equal(f.trend, 25);
});

test('with no history the forecast still works and says so (rate 1, no months)', () => {
  let s = empty();
  s.groups.push({id: 'g', name: 'G', capacity: 20});
  s = run(s, 'save', {entity: 'children', row: {id: 'k', name: 'K', birth: '2023-01-01', start: '2026-12-01', groupId: 'g', status: 'Посещает', plan: 'Месячный', fee: 1000000, discount: 0}});
  const f = revenueForecast(s, '2026-12-10');
  assert.deepEqual([f.rate, f.rateMonths, f.thisReceived, f.thisDebts, f.thisDue, f.oldDebts, f.nextCharges], [1, 0, 0, 1000000, 1000000, 0, 1000000]);
});

test('this month counts the usual attendance; old debts are apart', () => {
  let s = garden();
  // C came 10 of 20 marked days in November, paid nothing: 1 000 000 is an old debt
  s = run(s, 'save', {entity: 'children', row: {id: 'c', name: 'C', birth: '2023-01-01', start: '2026-11-02', groupId: 'g', status: 'Посещает', plan: 'Месячный', fee: 2500000, discount: 0}});
  const nov = days('2026-11', 20);
  for (const [i, d] of nov.entries()) s = run(s, 'attendance', {date: d, children: ['c'], status: i % 2 ? 'Присутствует' : 'Болезнь'});
  const f = revenueForecast(s, '2026-12-10');
  assert.ok(f.come < 1 && f.come > 0.8);
  assert.equal(f.oldDebts, 1300000);       // C's November + B's opening debt
  // 19 school days left at the usual share for all three; A has paid 1 000 000 of December
  assert.equal(f.thisDue, Math.round((500000 + 500000 - 1000000 + 3 * 19 * 100000 * f.come) / 1000) * 1000);
});
