import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty, type State} from './model.ts';
import {attendanceDrop, shiftDays} from './attendance-drop.ts';

// Two weeks before (Nov 2–15) and two weeks chosen (Nov 16–29); the garden works Monday to Saturday.
function garden() {
  const s: State = empty();
  s.groups.push({id: 'g1', name: 'G1', capacity: 20}, {id: 'g2', name: 'G2', capacity: 20});
  const kid = (id: string, groupId: string, start = '2026-10-01', status = 'Посещает') => s.children.push({id, name: id.toUpperCase(), groupId, start, status, birth: '2023-01-01', plan: 'Месячный', fee: 1, discount: 0});
  kid('steady', 'g1'); kid('falling', 'g1'); kid('away', 'g2'); kid('new', 'g2', '2026-11-23'); kid('left', 'g1', '2026-10-01', 'Выбыл');
  let id = 0;
  for (let d = '2026-11-02'; d <= '2026-11-29'; d = shiftDays(d, 1)) {
    if (new Date(d + 'T12:00:00Z').getUTCDay() === 0) continue;
    const chosen = d >= '2026-11-16';
    const mark = (childId: string, status: string) => s.attendance.push({id: 'a' + ++id, childId, date: d, status});
    mark('steady', 'Присутствует');
    mark('falling', !chosen || ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'].includes(d) ? 'Присутствует' : d === '2026-11-20' ? 'Болезнь' : 'Нет причины');
    if (!chosen || d < '2026-11-25') mark('away', 'Присутствует'); else if (d === '2026-11-25') mark('away', 'По заявлению');
    if (d >= '2026-11-23') mark('new', 'Присутствует');
  }
  return s;
}

test('the chosen period against the same length before: share of working days, change, days missed in a row', () => {
  const r = attendanceDrop(garden(), {from: '2026-11-16', to: '2026-11-29', drop: 20, low: 60, streak: 3});
  assert.equal(r.worked.length, 12);
  assert.equal(r.prevWorked.length, 12);
  assert.deepEqual([r.prevFrom, r.prevTo], ['2026-11-02', '2026-11-15']);
  const by = Object.fromEntries(r.rows.map(x => [x.child.id, x]));
  assert.equal(by.left, undefined);                  // children who left are not watched
  assert.deepEqual([by.falling.came, by.falling.rate, by.falling.prevRate, by.falling.change, by.falling.streak, by.falling.ill, by.falling.noReason, by.falling.lastCame],
    [4, 33.3, 100, -66.7, 8, 1, 7, '2026-11-19']);
  assert.deepEqual(by.falling.reasons, ['drop', 'low', 'streak']);
  // away: came Nov 16–24 (8 days), then one day on request and nothing after: 4 working days missed in a row
  assert.deepEqual([by.away.came, by.away.rate, by.away.streak, by.away.asked, by.away.reasons], [8, 66.7, 4, 1, ['drop', 'streak']]);
  assert.deepEqual([by.steady.rate, by.steady.change, by.steady.reasons], [100, 0, []]);
  // a child who started in the middle is measured from the start date only, and has no period before
  assert.deepEqual([by.new.worked, by.new.rate, by.new.prevRate, by.new.change], [6, 100, null, null]);
  assert.deepEqual(r.rows.slice(0, 2).map(x => x.child.id), ['falling', 'away']);
});

test('thresholds and the group filter', () => {
  const r = attendanceDrop(garden(), {from: '2026-11-16', to: '2026-11-29', drop: 50, low: 30, streak: 5, groupId: 'g2'});
  assert.deepEqual(r.rows.map(x => [x.child.id, x.reasons]), [['away', []], ['new', []]]);
});

test('a day only one group worked does not count as missed for the other group', () => {
  const s = garden();
  s.attendance.push({id: 'sun', childId: 'steady', date: '2026-11-29', status: 'Присутствует'});   // a Sunday, only G1
  const r = attendanceDrop(s, {from: '2026-11-16', to: '2026-11-29', drop: 20, low: 70, streak: 3});
  const row = (id: string) => r.rows.find(x => x.child.id === id)!;
  assert.equal(row('steady').worked, 13);
  assert.equal(row('new').worked, 6);
  assert.equal(row('new').rate, 100);
});
