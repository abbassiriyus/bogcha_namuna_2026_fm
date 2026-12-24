import assert from 'node:assert/strict';
import {test} from 'node:test';
import {childRemovalBlock, empty, reduce, type Row, type State} from './model.ts';
import {roleViewer} from './roles.ts';
import {AccessDenied, applyAction} from './role-state.ts';

let n = 0;
const run = (s: State, type: string, payload: Row) => reduce(s, {id: 'remove-save-' + ++n, type, payload}, 'owner');
const owner = {kind: 'admin', name: 'Владелец сада'} as any;
const manager = roleViewer({id: 'm', name: 'Menejer', rights: {children: 'edit', attendance: 'edit', groups: 'view'}}, 'Menejer', 'x');
const remove = (s: State, who: any, childId: string) => applyAction(s, who, {id: 'remove-child-' + ++n, type: 'removeChild', payload: {childId}}, 'admin@x', 'admin@x');

function garden() {
  let s = empty();
  s.groups.push({id: 'g1', name: 'Karamelki', capacity: 10});
  for (const id of ['keep', 'dup'])
    s = run(s, 'save', {entity: 'children', row: {id, name: 'Jabbarov MuhammadMurod', birth: '2024-09-22', start: '2026-12-01', groupId: 'g1', status: 'Посещает', plan: 'Месячный', fee: 2800000, discount: 0}});
  s.ledger.push(
    {id: 'c1', childId: 'dup', type: 'charge', date: '2026-12-01', amount: 112000, byDays: true, key: '2026-12:dup'},
    {id: 'c2', childId: 'dup', type: 'credit', date: '2026-12-01', amount: 112000, byDays: true, key: '2026-12:dup'},
    {id: 'p0', childId: 'dup', type: 'payment', date: '2026-12-10', amount: 312000, void: true, reason: 'ошибка'},
    {id: 'p1', childId: 'keep', type: 'payment', date: '2026-12-22', amount: 2080000, void: false},
  );
  s.attendance.push({childId: 'dup', date: '2026-12-01', status: 'Присутствует'}, {childId: 'keep', date: '2026-12-01', status: 'Присутствует'});
  s.tuition = {'2026-12:dup': {plan: 'Месячный', rate: 2800000} as any, '2026-12:keep': {plan: 'Месячный', rate: 2600000} as any};
  s.health = [{childId: 'dup', date: '2026-12-01', temp: 36.6}];
  s.crm = {leads: [{id: 'l1', childId: 'dup'} as any], visits: [], tasks: [], events: []} as any;
  return s;
}

test('the owner removes a duplicate card with everything that is only its own; the other card stays whole', () => {
  const s = remove(garden(), owner, 'dup');
  assert.deepEqual(s.children.map(c => c.id), ['keep']);
  assert.deepEqual(s.ledger.map(l => l.id), ['p1']);
  assert.deepEqual(s.attendance.map(a => a.childId), ['keep']);
  assert.deepEqual(Object.keys(s.tuition!), ['2026-12:keep']);
  assert.equal(s.health!.length, 0);
  assert.equal(s.crm!.leads[0].childId, undefined);
  const a = s.audit[0], d = JSON.parse(a.detail);
  assert.equal(a.type, 'removeChild');
  assert.equal(a.actorLabel, 'Владелец сада');
  assert.equal(d.name, 'Jabbarov MuhammadMurod');
  assert.deepEqual([d.removed.child.id, d.removed.ledger.length, d.removed.attendance.length, d.removed.health.length], ['dup', 3, 1, 1]);
});

test('money taken is never removed with a card; a closed month is not touched; only the owner may remove', () => {
  const s = garden();
  assert.match(childRemovalBlock(s, 'keep'), /оплаты или возвраты \(1 на 2\s080\s000 сум\)/);
  assert.throws(() => remove(s, owner, 'keep'), /оплаты или возвраты/);
  assert.equal(childRemovalBlock(s, 'dup'), '');   // its payment was cancelled
  assert.throws(() => remove({...s, closed: ['2026-12']}, owner, 'dup'), /закрытом месяце 2026-12/);
  assert.throws(() => remove(s, manager, 'dup'), AccessDenied);
  assert.throws(() => remove(s, owner, 'nobody'), /не найден/);
  // the same request twice removes once
  const once = remove(s, owner, 'dup');
  assert.equal(applyAction(once, owner, {id: 'remove-child-' + n, type: 'removeChild', payload: {childId: 'dup'}}, 'admin@x', 'admin@x').children.length, 1);
});
