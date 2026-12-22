import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty, type State} from './model.ts';
import {blankCrm, type Lead, type Visit} from './crm-data.ts';
import {roleViewer} from './roles.ts';
import {visibleState} from './role-state.ts';
import {trialStats} from './trial-stats.ts';

const lead = (id: string, stage: Lead['stage'], extra: Partial<Lead> = {}): Lead => ({id, stage, parent: 'Ota-ona ' + id, phone: '', messenger: '', name: 'Bola ' + id, birth: '', age: '', language: '', groupId: 'g1', desired: '', source: 'Instagram', owner: '@owner', created: '2026-11-01T10:00', changed: '2026-11-01T10:00', firstDue: '2026-11-01T10:15', ...extra});
const visit = (id: string, leadId: string, date: string, status: Visit['status'], groupId = 'g1'): Visit => ({id, leadId, kind: 'trial', groupId, date, time: '10:00', host: '@owner', status, note: '', created: '2026-11-01T10:00', changed: '2026-11-01T10:00'});

function garden(): State {
  const s = empty();
  s.groups = [{id: 'g1', name: 'Karamelki 1', capacity: 20, teacher: 'Уразбекова Азиза'}, {id: 'g2', name: 'Умняшки', capacity: 20, teacher: 'Абдумуминова Айжан'}];
  s.children = [{id: 'k1', name: 'Bola a', groupId: 'g1', status: 'Посещает', start: '2026-12-05'}, {id: 'k2', name: 'Bola b', groupId: 'g1', status: 'Выбыл', start: '2026-12-05'}, {id: 'k5', name: 'Bola e', groupId: 'g2', status: 'Посещает', start: '2026-12-08'}];
  const c = blankCrm();
  c.leads = [
    lead('a', 'won', {childId: 'k1', enrolledAt: '2026-12-04T12:00'}),
    lead('b', 'won', {childId: 'k2', enrolledAt: '2026-12-05T12:00'}),
    lead('c', 'lost', {lostReason: 'Цена'}),
    lead('d', 'visited'),
    lead('e', 'won', {childId: 'k5', enrolledAt: '2026-12-08T09:00'}),
    lead('f', 'booked'),
    lead('g', 'booked'),
    lead('h', 'won', {childId: 'k1', mergedInto: 'a'}),
  ];
  c.visits = [
    visit('v1', 'a', '2026-12-01', 'came'), visit('v1b', 'a', '2026-12-02', 'came'),
    visit('v2', 'b', '2026-12-02', 'came'),
    visit('v3', 'c', '2026-12-03', 'came'),
    visit('v4', 'd', '2026-12-10', 'came'),
    visit('v5', 'e', '2026-12-03', 'came', 'g1'), visit('v5b', 'e', '2026-12-04', 'came', 'g2'),
    visit('v6', 'f', '2026-12-09', 'missed'),
    visit('v7', 'g', '2026-12-28', 'planned'),
    visit('v8', 'h', '2026-12-01', 'came'),
    visit('v9', 'a', '2026-11-20', 'came'),
  ];
  c.events = [{id: 'e1', leadId: 'c', at: '2026-12-06T10:00', actor: '@owner', label: 'Сделка закрыта', note: 'Цена · дорого', from: 'visited', to: 'lost'}];
  s.crm = c;
  return s;
}

test('trial children per group: stayed, left after enrolment, refused, still deciding', () => {
  const r = trialStats(garden(), {start: '2026-12-01', end: '2026-12-31', today: '2026-12-22'});
  const g1 = r.groups.find(g => g.groupId === 'g1')!, g2 = r.groups.find(g => g.groupId === 'g2')!;
  assert.deepEqual([g1.came, g1.kept, g1.left, g1.lost, g1.pending, g1.missed, g1.upcoming], [4, 1, 1, 1, 1, 1, 1]);
  assert.equal(g1.rate, 33.3); // 1 of 3 decided
  assert.deepEqual(g1.reasons, [['Цена', 1]]);
  assert.deepEqual(g1.children.find(x => x.leadId === 'a')!.days, ['2026-12-01', '2026-12-02']);
  assert.equal(g1.children.find(x => x.leadId === 'a')!.decisionDays, 3);
  assert.equal(g1.children.find(x => x.leadId === 'c')!.decisionDays, 3);
  // a child that tried two groups counts for the last one
  assert.deepEqual([g2.came, g2.kept, g2.rate], [1, 1, 100]);
  assert.equal(r.total.came, 5);
  assert.equal(r.total.kept, 2);
  assert.equal(r.total.rate, 50);
});

test('the period chooses trial days; a merged deal is not counted twice', () => {
  const r = trialStats(garden(), {start: '2026-11-01', end: '2026-11-30', today: '2026-12-22'});
  assert.equal(r.total.came, 1);
  assert.equal(r.groups[0].children[0].days.join(), '2026-11-20');
  assert.ok(!trialStats(garden(), {start: '2026-12-01', end: '2026-12-31', today: '2026-12-22'}).children.some(x => x.leadId === 'h'));
});

test('teachers are ranked by retention, a teacher with too few decided families comes after', () => {
  const r = trialStats(garden(), {start: '2026-12-01', end: '2026-12-31', today: '2026-12-22'});
  assert.deepEqual(r.teachers.map(t => t.teacher), ['Уразбекова Азиза', 'Абдумуминова Айжан']);
});

test('a reports reader without the children list still sees who left, and the teachers', () => {
  const s = garden();
  const viewer = roleViewer({id: 'r1', name: 'Аналитик', rights: {crmReports: 'view'}} as never, 'an');
  const v = visibleState(s, viewer);
  const r = trialStats(v, {start: '2026-12-01', end: '2026-12-31', today: '2026-12-22'});
  assert.equal(r.groups.find(g => g.groupId === 'g1')!.left, 1);
  assert.equal(r.groups.find(g => g.groupId === 'g1')!.teacher, 'Уразбекова Азиза');
});
