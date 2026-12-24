import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty, type Row, type State} from './model.ts';
import {administrator, roleViewer, type Viewer} from './roles.ts';
import {AccessDenied, applyAction, visibleState} from './role-state.ts';
import {RNP_CHANNEL_IDS, sampleMonth} from './rnp.ts';

let n = 0;
const plan = (s: State, who: Viewer, payload: Row) => applyAction(s, who, {id: 'rnp-plan-' + ++n, type: 'rnpPlan', payload}, 'x@x', 'admin@x');
const analyst = roleViewer({id: 'a', name: 'Analitik', rights: {crmReports: 'edit'}}, 'Analitik', 'a');
const reader = roleViewer({id: 'r', name: 'Kuzatuvchi', rights: {crmReports: 'view'}}, 'Kuzatuvchi', 'r');
const seller = roleViewer({id: 's', name: 'Sotuvchi', rights: {crm: 'edit'}}, 'Sotuvchi', 's');

test('the owner types a channel plan; the counted rows follow it, an empty value gives the default back', () => {
  let s = plan(empty(), administrator(), {month: '2027-01', block: 'ig', key: 'budget', value: '1 200'});
  s = plan(s, administrator(), {month: '2027-01', block: 'ig', key: 'lq', value: '60,5'});
  assert.deepEqual(s.rnpPlans, {'2027-01': {ig: {budget: 1200, lq: 60.5}}});
  const ig = sampleMonth('2027-01', '2026-12-25', s.rnpPlans).blocks.find(b => b.id === 'ig')!;
  assert.equal(ig.plan.budget, 1200); assert.equal(ig.plan.lq, 60.5); assert.deepEqual(ig.typed, ['budget', 'lq']);
  assert.equal(s.audit[0].type, 'rnpPlan');
  s = plan(s, administrator(), {month: '2027-01', block: 'ig', key: 'budget', value: ''});
  s = plan(s, administrator(), {month: '2027-01', block: 'ig', key: 'lq', value: null});
  assert.equal(s.rnpPlans?.['2027-01'], undefined, 'nothing typed left for the month');
  assert.equal(sampleMonth('2027-01', '2026-12-25', s.rnpPlans).blocks[0].plan.budget, 900, 'the default plan again');
});

test('bad values and unknown channels are refused', () => {
  assert.throws(() => plan(empty(), administrator(), {month: '2027-01', block: 'ig', key: 'lq', value: 140}), /от 0 до 100/);
  assert.throws(() => plan(empty(), administrator(), {month: '2027-01', block: 'xx', key: 'lq', value: 10}), /Канал/);
  assert.throws(() => plan(empty(), administrator(), {month: '2027-01', block: 'ig', key: 'romi', value: 10}), /Показатель/);
  assert.throws(() => plan(empty(), administrator(), {month: '2027-13', block: 'ig', key: 'leads', value: 10}), /месяц/);
  assert.deepEqual(RNP_CHANNEL_IDS, sampleMonth('2026-12', '2026-12-25').blocks.map(b => b.id));
});

test('who may type: funnel analytics «edit»; «view» and sellers may not, and only analytics readers see the plans', () => {
  const s = plan(empty(), analyst, {month: '2027-01', block: 'fb', key: 'leads', value: 90});
  assert.equal(s.rnpPlans?.['2027-01'].fb.leads, 90);
  for (const who of [reader, seller]) assert.throws(() => plan(s, who, {month: '2027-01', block: 'fb', key: 'leads', value: 1}), AccessDenied);
  assert.deepEqual(visibleState(s, reader).rnpPlans, s.rnpPlans);
  assert.equal(visibleState(s, seller).rnpPlans, undefined);
});
