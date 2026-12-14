import test from 'node:test';
import assert from 'node:assert/strict';
import {demo, today} from './model.ts';
import {advisorFacts} from './advisor.ts';

test('adviser facts: the sections are there and no names or telephones leave the base', () => {
  const s = demo(), text = advisorFacts(s, today());
  for (const part of ['ДЕТИ И ГРУППЫ', 'ПОСЕЩАЕМОСТЬ', 'ДЕНЬГИ ПО МЕСЯЦАМ', 'ПРОГНОЗ', 'ДОЛГИ', 'СОТРУДНИКИ', 'СКЛАД']) assert.ok(text.includes(part), part);
  for (const c of s.children) { assert.ok(!text.includes(String(c.name)), 'child name'); if (c.parent) assert.ok(!text.includes(String(c.parent)), 'parent name'); if (c.phone) assert.ok(!text.includes(String(c.phone)), 'phone'); }
  for (const p of s.staff) assert.ok(!text.includes(String(p.name)), 'staff name');
  assert.ok(text.length < 8000, 'short enough');
});

test('adviser facts: an empty kindergarten still gives a text', () => {
  const s = demo(); s.children = []; s.ledger = []; s.attendance = []; s.staff = [];
  assert.match(advisorFacts(s, today()), /Посещают: 0/);
});
