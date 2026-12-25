import test from 'node:test';
import assert from 'node:assert/strict';
import { historyGroup, historyLines } from './crm-history.ts';
import type { Entry } from './crm-data.ts';

const e = (id: string, label: string, note = '', extra: Partial<Entry> = {}): Entry => ({ id, leadId: 'l1', at: '2026-12-0' + id + 'T10:00', actor: 'Телефония', label, note, ...extra });

test('a deal\'s history says from where to where, who called whom and what was said', () => {
  const lines = historyLines([
    e('1', 'Новая заявка', 'Звонок', { to: 'fresh' }),
    e('2', 'Звонок', 'Нет ответа · Исходящий звонок', { callId: 'c1' }),
    e('3', 'Перезвонить', '', { to: 'recall' }),
    e('4', 'Пропущенный звонок', '', { callId: 'c2' }),
    e('5', 'Звонок', 'Связались · Входящий звонок · 2 мин 5 с · Мама спросила цену и записалась на визит', { callId: 'c3', score: 82, reviewed: true }),
    e('6', 'На связи', '', { from: 'recall', to: 'contact' }),
    e('7', 'Звонок', 'Связались · Исходящий звонок · 40 с', { callId: 'c4' }),
    e('8', 'Звонок', 'Связались · Обещали подумать'),
    e('9', 'Задача выполнена', 'Перезвонить'),
  ]);
  assert.deepEqual(lines.map((l) => l.kind), ['stage', 'out', 'stage', 'missed', 'in', 'stage', 'out', 'contact', 'task']);
  // a stage change without its «from» (old lines) takes it from the stage before
  assert.equal(lines[2].from, 'fresh'); assert.equal(lines[5].from, 'recall'); assert.equal(lines[0].from, undefined);
  assert.deepEqual([lines[1].result, lines[1].length, lines[1].talk], ['Нет ответа', undefined, '']);
  assert.deepEqual([lines[4].title, lines[4].result, lines[4].length, lines[4].talk], ['Входящий звонок', 'Связались', '2 мин 5 с', 'Мама спросила цену и записалась на визит']);
  assert.deepEqual([lines[6].length, lines[6].talk], ['40 с', '']);
  assert.deepEqual([lines[7].result, lines[7].talk], ['Связались', 'Обещали подумать']);
  assert.deepEqual(lines.map(historyGroup), ['stage', 'call', 'stage', 'call', 'call', 'stage', 'call', 'call', 'task']);
});
