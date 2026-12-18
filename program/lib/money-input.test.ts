import {test} from 'node:test';
import assert from 'node:assert/strict';
import {groupDigits, moneyValue} from './money-input.ts';

test('sums are grouped by three digits', () => {
  assert.equal(groupDigits('30000000'), '30 000 000');
  assert.equal(groupDigits(2500000), '2 500 000');
  assert.equal(groupDigits('2 500 0001'), '25 000 001');
  assert.equal(groupDigits('0005'), '5');
  assert.equal(groupDigits(''), '');
  assert.equal(groupDigits('12a3'), '123');
  assert.equal(groupDigits(999), '999');
  assert.equal(groupDigits(1000), '1 000');
});

test('a grouped sum gives its number back', () => {
  assert.equal(moneyValue('30 000 000'), 30000000);
  assert.equal(moneyValue(''), 0);
  assert.equal(moneyValue('1 000'), 1000);
});
