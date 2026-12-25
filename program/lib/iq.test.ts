import test from 'node:test';
import assert from 'node:assert/strict';
import { ABILITIES, GAMES, TEST_POOL, testGames, addIq, ageLevel, ageOn, foldIq, latestIq, levelsOf, normsOf, playAge, profileOf, scoreOf, validMetrics, type IqRow } from './iq.ts';
import { empty, reduce, today, type Row, type State } from './model.ts';
import { roleViewer } from './roles.ts';
import { AccessDenied, applyAction, visibleState } from './role-state.ts';

test('age: full years on the day; the games play 3–7', () => {
  assert.equal(ageOn('2021-12-26', '2026-12-25'), 4);
  assert.equal(ageOn('2021-12-25', '2026-12-25'), 5);
  assert.equal(ageOn('', '2026-12-25'), 0);
  assert.equal(ageOn('2027-01-01', '2026-12-25'), 0);
  assert.deepEqual([0, 2, 3, 5.9, 7, 12].map(playAge), [5, 3, 3, 5, 7, 7]);
});

test('points: accuracy and speed against the age; an average child gets about 70', () => {
  // 6 answers, one mistake, at the usual pace of a five-year-old (4.5 s an answer in «odd»)
  const usual = scoreOf('odd', 5, { right: 6, wrong: 1, ms: 27000 });
  assert.ok(usual >= 66 && usual <= 76, String(usual));
  assert.equal(scoreOf('odd', 5, { right: 6, wrong: 0, ms: 13500 }), 100); // no mistakes, twice as fast
  assert.ok(scoreOf('odd', 5, { right: 6, wrong: 6, ms: 60000 }) < 50);
  // the same figures are worth more for a younger child
  assert.ok(scoreOf('odd', 3, { right: 6, wrong: 1, ms: 27000 }) > scoreOf('odd', 7, { right: 6, wrong: 1, ms: 27000 }));
  assert.equal(scoreOf('catch', 5, { right: 0, wrong: 12, ms: 0 }), 5);
  // «Ketma-ketlik» counts the longest row repeated
  assert.equal(scoreOf('sequence', 5, { right: 4, wrong: 2, ms: 1, level: 4 }), 78);
  assert.ok(scoreOf('sequence', 5, { right: 0, wrong: 2, ms: 1, level: 0 }) < 30);
  for (const g of GAMES) { const v = scoreOf(g.id, 5, { right: 5, wrong: 1, ms: 20000, level: 3 }); assert.ok(v >= 5 && v <= 100, g.id); }
  // every game has its usual pace: an average play (most answers right, the usual pace) gives about 70 at every level
  for (const g of GAMES) if (g.id !== 'sequence') for (const lv of [1, 3, 5]) {
    const fast = scoreOf(g.id, lv + 2, { right: 10, wrong: 0, ms: 10 }), slow = scoreOf(g.id, lv + 2, { right: 10, wrong: 0, ms: 3_000_000_000 });
    assert.equal(fast, 100, g.id); assert.equal(slow, 60, g.id);
  }
  assert.equal(new Set(GAMES.map((g) => g.id)).size, GAMES.length);
  // the test: a game of every ability and a fifth one, never one game twice
  for (const a of ABILITIES) assert.ok(TEST_POOL[a].length >= 3 && TEST_POOL[a].every((id) => GAMES.some((g) => g.id === id && g.ability === a)), a);
  const first = <T,>(_: string, items: readonly T[], skip: readonly T[]) => items.find((x) => !skip.includes(x)) as T;
  const picked = testGames(first);
  assert.equal(picked.length, 5); assert.equal(new Set(picked).size, 5);
  assert.deepEqual(picked.slice(0, 4).map((id) => GAMES.find((g) => g.id === id)?.ability), ABILITIES);
  assert.equal(validMetrics({ right: 3, wrong: 0, ms: 1000 }), true);
  assert.equal(validMetrics({ right: -1, wrong: 0, ms: 1000 }), false);
  assert.equal(validMetrics({ right: 3, wrong: 0, ms: 1.5 }), false);
});

test('levels: the child starts at the level of the age; three stars open the next; a harder level is worth more', () => {
  assert.deepEqual([3, 5, 7, 9].map(ageLevel), [1, 3, 5, 5]);
  const m = { right: 6, wrong: 1, ms: 27000 };
  assert.equal(scoreOf('odd', 5, m), scoreOf('odd', 5, m, 3)); // without a level: that of the age
  assert.ok(scoreOf('odd', 5, m, 4) > scoreOf('odd', 5, m, 3) && scoreOf('odd', 5, m, 3) > scoreOf('odd', 5, m, 2));
  const rows: IqRow[] = [];
  assert.equal(levelsOf(rows, 'c', 5).odd, 3);
  addIq(rows, { childId: 'c', date: '2026-12-24', age: 5 }, 'odd', 79, 1, 3);
  assert.equal(levelsOf(rows, 'c', 5).odd, 3); // two stars: the same level
  addIq(rows, { childId: 'c', date: '2026-12-25', age: 5 }, 'odd', 85, 1, 3);
  assert.deepEqual([levelsOf(rows, 'c', 5).odd, levelsOf(rows, 'c', 5).pairs, levelsOf(rows, 'other', 5).odd], [4, 3, 3]);
  addIq(rows, { childId: 'c', date: '2026-12-25', age: 5 }, 'odd', 90, 1, 5);
  assert.equal(levelsOf(rows, 'c', 5).odd, 5); // the 5th is the last
  assert.equal(rows.find((r) => r.date === '2026-12-25')!.lv, 5);
});

const row = (childId: string, game: string, score: number, date = '2026-12-20', age = 5): IqRow => ({ id: `${date}:${childId}:${game}`, date, childId, game, score, ms: 1000, n: 1, age });

test('a day keeps the best points and counts the plays; old days fold into months', () => {
  const rows: IqRow[] = [];
  addIq(rows, { childId: 'c1', date: '2026-12-25', age: 5 }, 'odd', 60, 3000);
  addIq(rows, { childId: 'c1', date: '2026-12-25', age: 5 }, 'odd', 80, 2000);
  addIq(rows, { childId: 'c1', date: '2026-12-25', age: 5 }, 'odd', 70, 1000);
  assert.deepEqual(rows.map((r) => [r.score, r.ms, r.n]), [[80, 2000, 3]]);
  const old = [row('c1', 'odd', 50, '2026-03-02'), row('c1', 'odd', 75, '2026-03-20'), row('c1', 'pairs', 40, '2026-03-20'), row('c1', 'odd', 66, '2026-12-01')];
  const folded = foldIq(old, '2026-12-25');
  assert.deepEqual(folded.map((r) => [r.id, r.score, r.n]).sort(), [['2026-03:c1:odd', 75, 2], ['2026-03:c1:pairs', 40, 1], ['2026-12-01:c1:odd', 66, 1]]);
  assert.equal(foldIq(folded, '2026-12-25'), folded); // nothing more to fold
});

test('the index needs three abilities; 100 is the average of the age', () => {
  const rows = [row('a', 'pairs', 70), row('a', 'catch', 70)];
  assert.equal(profileOf(rows, 'a', '2026-12-25').index, null);
  rows.push(row('a', 'odd', 70));
  const p = profileOf(rows, 'a', '2026-12-25');
  assert.equal(p.index, 100);
  assert.deepEqual(p.abilities, { memory: 70, speed: 70, attention: 70, logic: null });
  assert.equal(profileOf([row('b', 'pairs', 94), row('b', 'catch', 94), row('b', 'odd', 94), row('b', 'count', 94)], 'b', '2026-12-25').index, 130);
  // results older than four months do not count for the index, but the plays are remembered
  const stale = profileOf([row('c', 'pairs', 90, '2026-06-01'), row('c', 'catch', 90, '2026-06-01'), row('c', 'odd', 90, '2026-06-01')], 'c', '2026-12-25');
  assert.deepEqual([stale.index, stale.plays], [null, 3]);
});

test('with twelve children of the age the kindergarten\'s own norms are used', () => {
  const rows = Array.from({ length: 12 }, (_, i) => row('k' + i, 'odd', 40 + i * 4));
  const norm = normsOf(latestIq(rows, '2026-12-25'));
  assert.equal(norm('odd', 5).own, true);
  assert.equal(Math.round(norm('odd', 5).mean), 62);
  assert.equal(norm('odd', 6).own, false);
  assert.equal(norm('pairs', 5).mean, 70);
});

let n = 0;
const run = (s: State, type: string, payload: Row) => reduce(s, { id: 'iq-test-' + ++n, type, payload }, 'owner');
function nursery() {
  let s = empty();
  s.groups.push({ id: 'g', name: 'Karamelki', capacity: 20 });
  for (const [id, name, birth] of [['a', 'Bola Bir', '2021-06-01'], ['b', 'Bola Ikki', '']])
    s = run(s, 'save', { entity: 'children', row: { id, name, birth: birth || '2022-01-01', start: '2026-11-01', groupId: 'g', status: 'Посещает', plan: 'Месячный', fee: 1000000, discount: 0 } });
  return s;
}

test('the program saves a game for the child, counting the points itself', () => {
  const s0 = nursery(), date = today();
  const act = (payload: Row) => run(s0, 'iq', payload);
  const s1 = act({ childId: 'a', date, results: [{ game: 'odd', right: 6, wrong: 0, ms: 12000, score: 1 }, { game: 'pairs', right: 6, wrong: 1, ms: 40000 }] });
  assert.deepEqual(s1.iq!.map((r) => [r.childId, r.game, r.n, r.age, r.lv]), [['a', 'odd', 1, 5, 3], ['a', 'pairs', 1, 5, 3]]);
  assert.equal(run(s0, 'iq', { childId: 'a', date, results: [{ game: 'odd', right: 6, wrong: 0, ms: 12000, lv: 4 }] }).iq![0].lv, 4);
  assert.throws(() => act({ childId: 'a', date, results: [{ game: 'odd', right: 1, wrong: 0, ms: 1, lv: 9 }] }));
  assert.ok(s1.iq![0].score > 60, 'the points are counted by the program, not taken from the device');
  assert.equal(run(s1, 'iq', { childId: 'a', date, results: [{ game: 'odd', right: 6, wrong: 3, ms: 40000 }] }).iq!.find((r) => r.game === 'odd')!.n, 2);
  assert.throws(() => act({ childId: 'nobody', date, results: [{ game: 'odd', right: 1, wrong: 0, ms: 1 }] }));
  assert.throws(() => act({ childId: 'a', date, results: [{ game: 'chess', right: 1, wrong: 0, ms: 1 }] }));
  assert.throws(() => act({ childId: 'a', date: '2999-01-01', results: [{ game: 'odd', right: 1, wrong: 0, ms: 1 }] }));
  assert.throws(() => act({ childId: 'a', date, results: [{ game: 'odd', right: 1e9, wrong: 0, ms: 1 }] }));
  assert.throws(() => act({ childId: 'a', date, results: [] }));
  // the child's card removed: the games go with it
  assert.equal((run(s1, 'removeChild', { childId: 'a' }).iq ?? []).length, 0);
});

test('a teacher with the «IQ игры» right sees her groups\' children with birth dates and saves their games; a viewer does not save', () => {
  const s = run(nursery(), 'iq', { childId: 'a', date: today(), results: [{ game: 'odd', right: 6, wrong: 0, ms: 12000 }] });
  const role = { id: 'r', name: 'Tarbiyachi', rights: { iq: 'edit' as const } };
  const teacher = roleViewer(role, 'T', 't', ['g']), stranger = roleViewer(role, 'S', 's', ['other']), viewer = roleViewer({ id: 'v', name: 'Kuzatuvchi', rights: { iq: 'view' } }, 'V');
  const seen = visibleState(s, teacher);
  assert.deepEqual(seen.children.map((c) => Object.keys(c).sort()), [['birth', 'groupId', 'id', 'name', 'start', 'status'], ['birth', 'groupId', 'id', 'name', 'start', 'status']]);
  assert.equal(seen.iq?.length, 1);
  assert.equal(seen.ledger.length, 0);
  assert.equal(visibleState(s, roleViewer({ id: 'n', name: 'Hamshira', rights: { health: 'edit' } }, 'N')).iq, undefined);
  const game = { id: 'iq-role-1', type: 'iq', payload: { childId: 'b', date: today(), results: [{ game: 'catch', right: 10, wrong: 2, ms: 11000 }] } };
  assert.equal(applyAction(s, teacher, game, 't@x', 'admin@x').iq!.length, 2);
  assert.throws(() => applyAction(s, viewer, { ...game, id: 'iq-role-2' }, 'v@x', 'admin@x'), AccessDenied);
  // a teacher of another group neither sees these children nor saves for them
  assert.equal(visibleState(s, stranger).children.length, 0);
  assert.throws(() => applyAction(s, stranger, { ...game, id: 'iq-role-3' }, 's@x', 'admin@x'), AccessDenied);
});
