import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty, reduce, type Row, type State} from './model.ts';
import {administrator, roleViewer, type Viewer} from './roles.ts';
import {AccessDenied, applyAction} from './role-state.ts';

let n = 0;
function garden() {
  let s = empty();
  s.groups.push({id: 'g1', name: 'Karamelki', age: '3–4', teacher: 'Dilnoza', capacity: 2}, {id: 'g2', name: 'Quyosh', capacity: 5});
  for (const [id, status] of [['a', 'Посещает'], ['b', 'Посещает'], ['c', 'Ожидание']])
    s = reduce(s, {id: 'child-save-' + id, type: 'save', payload: {entity: 'children', row: {id, name: id.toUpperCase(), birth: '2023-01-01', start: '2026-10-01', groupId: 'g1', status, plan: 'Месячный', fee: 2000000, discount: 0}}}, 'owner');
  return s;
}
const role = {id: 'm', name: 'Menejer', rights: {children: 'add', attendance: 'add', groups: 'view'}} as const;
const manager = roleViewer(role, 'Menejer', 'x');
const nurse = roleViewer({id: 'h', name: 'Hamshira', rights: {health: 'edit', groups: 'view'}}, 'Hamshira', 'h');
const seats = (s: State, who: Viewer, groupId: string, capacity: unknown) => applyAction(s, who, {id: 'group-seats-' + ++n, type: 'groupSeats', payload: {groupId, capacity} as Row}, 'x@x', 'admin@x');

test('the owner and the manager change the number of places; nothing else in the group changes', () => {
  for (const who of [administrator(), manager]) {
    const s = seats(garden(), who, 'g1', 25);
    assert.deepEqual(s.groups[0], {id: 'g1', name: 'Karamelki', age: '3–4', teacher: 'Dilnoza', capacity: 25});
    assert.equal(s.groups[1].capacity, 5);
    assert.equal(s.audit[0].type, 'groupSeats');
  }
});

test('never fewer places than attending children, whole numbers only', () => {
  const s = garden();
  assert.throws(() => seats(s, manager, 'g1', 1), /меньше/);
  assert.equal(seats(s, manager, 'g1', 2).groups[0].capacity, 2);   // the waiting child takes no place
  for (const bad of [0, -3, 2.5, 501, '20', NaN, null]) assert.throws(() => seats(s, manager, 'g1', bad), /от 1 до 500/);
  assert.throws(() => seats(s, manager, 'nope', 10), /группу/);
});

test('others may not, and a manager of some groups changes only those', () => {
  const s = garden();
  assert.throws(() => seats(s, nurse, 'g1', 10), AccessDenied);
  const scoped = roleViewer(role, 'Menejer', 'x', ['g2']);
  assert.throws(() => seats(s, scoped, 'g1', 10), AccessDenied);
  assert.equal(seats(s, scoped, 'g2', 10).groups[1].capacity, 10);
  // the manager still cannot rewrite the group itself
  assert.throws(() => applyAction(s, manager, {id: 'group-save-1', type: 'save', payload: {entity: 'groups', row: {id: 'g1', name: 'X', capacity: 9}}}, 'x@x', 'admin@x'), AccessDenied);
});
