import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty, reduce, type Row, type State} from './model.ts';
import {roleViewer} from './roles.ts';
import {AccessDenied, applyAction} from './role-state.ts';

let n = 0;
const run = (s: State, type: string, payload: Row) => reduce(s, {id: 'move-' + ++n, type, payload}, 'owner');
function garden() {
  let s = empty();
  s.groups.push({id: 'g1', name: 'Karamelki', capacity: 3}, {id: 'g2', name: 'Quyosh', capacity: 2});
  for (const [id, groupId, status] of [['a', 'g1', 'Посещает'], ['b', 'g1', 'Посещает'], ['c', 'g1', 'Ожидание'], ['d', 'g2', 'Посещает']])
    s = run(s, 'save', {entity: 'children', row: {id, name: id.toUpperCase(), birth: '2023-01-01', start: '2026-10-01', groupId, status, plan: 'Месячный', fee: 2000000, discount: 300000}});
  s.access = {roles: [{id: 'm', name: 'Menejer', rights: {children: 'add', attendance: 'add', groups: 'view'}}], members: [{staffId: 'x', email: 'menejer@x', roleId: 'm'}]};
  return s;
}
const manager = roleViewer({id: 'm', name: 'Menejer', rights: {children: 'add', attendance: 'add', groups: 'view'}}, 'Menejer', 'x');
const nurse = roleViewer({id: 'h', name: 'Hamshira', rights: {health: 'edit'}}, 'Hamshira', 'h');
const move = (s: State, who: typeof manager, childIds: string[], groupId: string) => applyAction(s, who, {id: 'move-group-' + ++n, type: 'moveGroup', payload: {childIds, groupId}}, 'menejer@x', 'admin@x');

test('the manager moves one child or several to another group; nothing else on the card changes', () => {
  let s = garden();
  s = move(s, manager, ['a'], 'g2');
  const a = s.children.find(c => c.id === 'a')!;
  assert.deepEqual([a.groupId, a.fee, a.discount, a.status], ['g2', 2000000, 300000, 'Посещает']);
  // G2 is now full (D and A), but C only waits for a place, so takes no seat
  s = move(s, manager, ['c'], 'g2');
  assert.equal(s.children.find(c => c.id === 'c')!.groupId, 'g2');
  assert.throws(() => move(s, manager, ['b'], 'g2'), /свободных мест/);
});

test('seats, unknown children and rights are checked', () => {
  const s = garden();
  assert.throws(() => move(s, manager, ['a', 'b'], 'g2'), /свободных мест/);
  assert.throws(() => move(s, manager, ['zz'], 'g2'), /не найден/);
  assert.throws(() => move(s, manager, ['d'], 'g2'), /уже в этой группе/);
  assert.throws(() => move(s, manager, ['a'], 'nope'), /группу/);
  assert.throws(() => move(s, nurse, ['a'], 'g2'), AccessDenied);
  const t = move(s, manager, ['c', 'd'], 'g1');   // C is already there, D comes: 3 of 3 seats
  assert.deepEqual(t.children.map(c => c.groupId), ['g1', 'g1', 'g1', 'g1']);
});
