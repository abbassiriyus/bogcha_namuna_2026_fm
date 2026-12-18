import assert from 'node:assert/strict';
import {test} from 'node:test';
import zlib from 'node:zlib';
import {empty, expenseCategoryList, reduce, type Row, type State} from './model.ts';
import {cashFlow, cashLines, childrenSheet, periods, mergeSplit} from './cash-sheet.ts';
import {docSheets, headGrid} from './table-doc.ts';
import {sheetNames, xlsx} from './xlsx.ts';

let n = 0;
const run = (s: State, type: string, payload: Row) => reduce(s, {id: 'sheet-test-' + ++n, type, payload}, 'owner');
function nursery() {
  let s = empty();
  s.groups.push({id: 'g1', name: 'Karamelki 1', capacity: 20}, {id: 'g2', name: 'Сольнышко', capacity: 20});
  s = run(s, 'billing', {mode: 'days'});
  s = run(s, 'save', {entity: 'children', row: {id: 'a', name: 'Abdujabbarov Yusuf', birth: '2023-01-01', start: '2026-11-01', groupId: 'g1', status: 'Посещает', plan: 'Месячный', fee: 2600000, discount: 0}});
  s = run(s, 'save', {entity: 'children', row: {id: 'b', name: 'Axmedova Ravshana', birth: '2023-01-01', start: '2026-11-01', groupId: 'g2', status: 'Посещает', plan: 'Месячный', fee: 2600000, discount: 1300000}});
  s = run(s, 'save', {entity: 'children', row: {id: 'c', name: 'Old one', birth: '2022-01-01', start: '2026-01-01', groupId: 'g2', status: 'Выбыл', plan: 'Месячный', fee: 2600000, discount: 0}});
  return s;
}
const mark = (s: State, id: string, date: string, status = 'Присутствует') => run(s, 'attendance', {date, children: [id], status});
// Monday to Saturday of November 2026, the first `count` of them
const novemberDays = (count: number) => {
  const out: string[] = [];
  for (let d = 1; out.length < count; d++) { const day = '2026-11-' + String(d).padStart(2, '0'); if (new Date(day + 'T12:00:00Z').getUTCDay() !== 0) out.push(day); }
  return out;
};

test('a month: the fee by the days come, paid in two ways, the overpayment — and it matches the child account', () => {
  let s = nursery();
  for (const d of novemberDays(20)) s = mark(s, 'a', d);
  s = run(s, 'ledger', {type: 'payment', childId: 'a', amount: 2536000, date: '2026-11-05', method: 'Наличные', category: 'Обучение', note: '',
    parts: [{method: 'Наличные', amount: 1000000}, {method: 'Карта', amount: 1536000}]});
  const [g1] = childrenSheet(s, '2026-11-01', '2026-11-30');
  const r = g1.rows[0];
  assert.equal(g1.name, 'Karamelki 1');
  assert.deepEqual([r.rate, r.planned, r.came, r.gross, r.missedDays, r.missedSum, r.discount, r.due], [104000, 25, 20, 2600000, 5, 520000, 0, 2080000]);
  assert.deepEqual(r.paidBy, {'Наличные': 1000000, 'Карта': 1536000});
  assert.deepEqual([r.paid, r.debt, r.over], [2536000, 0, 456000]);
  // billing by days charged the same 2 080 000, so the account shows the same overpayment
  assert.deepEqual([r.accountDebt, r.accountOver], [0, 456000]);
});

test('a discount and a debt; a child who left without anything in the period is not listed', () => {
  let s = nursery();
  for (const d of novemberDays(10)) s = mark(s, 'b', d);
  s = run(s, 'ledger', {type: 'payment', childId: 'b', amount: 200000, date: '2026-11-20', method: 'Click', category: 'Обучение', note: ''});
  const groups = childrenSheet(s, '2026-11-01', '2026-11-30');
  const g2 = groups.find(g => g.id === 'g2')!;
  assert.equal(g2.rows.length, 1);
  const r = g2.rows[0];
  assert.deepEqual([r.rate, r.came, r.due, r.paid, r.debt, r.over], [52000, 10, 520000, 200000, 320000, 0]);
  assert.deepEqual([g2.total.due, g2.total.debt], [520000, 320000]);
});

test('a week: the expected days are Monday to Saturday, from the start date on', () => {
  let s = nursery();
  for (const d of ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05']) s = mark(s, 'a', d);
  s = mark(s, 'a', '2026-11-06', 'Болезнь');
  const r = childrenSheet(s, '2026-11-02', '2026-11-08').find(g => g.id === 'g1')!.rows[0];
  assert.deepEqual([r.planned, r.came, r.missedDays, r.gross, r.missedSum, r.due], [6, 4, 2, 624000, 208000, 416000]);
});

test('money in and out by day and by payment method; cancelled lines do not count', () => {
  let s = nursery();
  s = run(s, 'ledger', {type: 'payment', childId: 'a', amount: 1000000, date: '2026-11-02', method: 'Наличные', category: 'Обучение', note: ''});
  s = run(s, 'ledger', {type: 'expense', amount: 50000, date: '2026-11-02', method: 'Наличные', category: 'Хозтовары', note: 'Ruchka'});
  s = run(s, 'ledger', {type: 'expense', amount: 300000, date: '2026-11-03', method: 'Карта', category: 'Ремонт', note: ''});
  s = run(s, 'ledger', {type: 'expense', amount: 999, date: '2026-11-03', method: 'Карта', category: 'Ремонт', note: 'mistake'});
  s = run(s, 'void', {id: s.ledger.at(-1)!.id, reason: 'mistake'});
  const flow = cashFlow(cashLines(s, '2026-11-01', '2026-11-30'));
  assert.deepEqual([flow.total.in, flow.total.out], [1000000, 350000]);
  assert.deepEqual(flow.total.inBy, {'Наличные': 1000000});
  // expenses are always paid in cash, whatever type is sent
  assert.deepEqual(flow.total.outBy, {'Наличные': 350000});
  assert.deepEqual(flow.days.map(([d, f]) => [d, f.in, f.out]), [['2026-11-03', 0, 300000], ['2026-11-02', 1000000, 50000]]);
});

test('a new kind of expense stays in the list, the same kind written again is not doubled', () => {
  let s = nursery();
  assert.ok(!expenseCategoryList(s).includes('Internet'));
  s = run(s, 'ledger', {type: 'expense', amount: 100000, date: '2026-11-02', method: 'Наличные', category: '  Internet ', note: ''});
  assert.equal(s.ledger.at(-1)!.category, 'Internet');
  s = run(s, 'ledger', {type: 'expense', amount: 100000, date: '2026-11-03', method: 'Наличные', category: 'internet', note: ''});
  assert.equal(s.ledger.at(-1)!.category, 'Internet');
  s = run(s, 'ledger', {type: 'expense', amount: 100000, date: '2026-11-03', method: 'Наличные', category: 'аренда', note: ''});
  assert.equal(s.ledger.at(-1)!.category, 'Аренда');
  assert.equal(expenseCategoryList(s).filter(k => k === 'Internet').length, 1);
  assert.throws(() => run(s, 'ledger', {type: 'expense', amount: 1, date: '2026-11-03', method: 'Наличные', category: 'x'.repeat(61), note: ''}));
});

test('period buttons: a week starts on Monday', () => {
  const p = periods('2026-12-10');
  assert.deepEqual(p.week, ['2026-12-07', '2026-12-10']);
  assert.deepEqual(p.lastWeek, ['2026-11-30', '2026-12-06']);
  assert.deepEqual(p.yesterday, ['2026-12-09', '2026-12-09']);
  assert.deepEqual(p.lastMonth, ['2026-11-01', '2026-11-30']);
  assert.deepEqual(periods('2026-12-07').week, ['2026-12-07', '2026-12-07']);
  assert.deepEqual(periods('2026-12-13').week, ['2026-12-07', '2026-12-13']);
});

// Reads the stored ZIP back: names and contents, checking each CRC.
function unzip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset), files = new Map<string, string>();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const crc = view.getUint32(at + 14, true), size = view.getUint32(at + 18, true), nameLen = view.getUint16(at + 26, true);
    const name = new TextDecoder().decode(bytes.slice(at + 30, at + 30 + nameLen)), data = bytes.slice(at + 30 + nameLen, at + 30 + nameLen + size);
    assert.equal(zlib.crc32(data), crc, name);
    files.set(name, new TextDecoder().decode(data));
    at += 30 + nameLen + size;
  }
  return files;
}

test('the Excel file: sheets per group, two-level headings merged, numbers as numbers', () => {
  const doc = {title: 'Namuna Baby', sub: '01.11.2026 – 30.11.2026', blocks: [
    {sheet: 'Karamelki 1', head: [[{text: '№', rowspan: 2}, {text: 'Kelmagan', colspan: 2}], [{text: 'kuni'}, {text: 'summasi'}]], rows: [[1, 5, 520000]], total: ['Jami', 5, 520000]},
    {sheet: 'Jami', head: [[{text: 'Guruh'}]], rows: [['Karamelki 1 & <2>']]},
  ]};
  const grid = headGrid(doc.blocks[0].head);
  assert.deepEqual(grid.cells.map(c => [c.r, c.c]), [[0, 0], [0, 1], [1, 1], [1, 2]]);
  const sheets = docSheets(doc);
  assert.deepEqual(sheets[0].merges, ['A4:A5', 'B4:C4']);
  const files = unzip(xlsx(sheets));
  assert.deepEqual([...files.keys()], ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']);
  assert.match(files.get('xl/workbook.xml')!, /<sheet name="Karamelki 1" sheetId="1" r:id="rId1"\/><sheet name="Jami" sheetId="2"/);
  const one = files.get('xl/worksheets/sheet1.xml')!;
  assert.match(one, /<c r="C6" s="2"><v>520000<\/v><\/c>/);
  assert.match(one, /<mergeCell ref="B4:C4"\/>/);
  assert.match(files.get('xl/worksheets/sheet2.xml')!, /Karamelki 1 &amp; &lt;2&gt;/);
  assert.deepEqual(sheetNames(['A/B', 'a/b', 'x'.repeat(40)]), ['A B', 'a b (2)', 'x'.repeat(31)]);
});

test('a payment paid in parts is one row with the sum per payment type', () => {
  let s = nursery();
  s = run(s, 'ledger', {type: 'payment', childId: 'a', amount: 1500000, date: '2026-11-05', method: 'Наличные', category: 'Обучение', note: '',
    parts: [{method: 'Наличные', amount: 1000000}, {method: 'Карта', amount: 500000}]});
  s = run(s, 'ledger', {type: 'payment', childId: 'a', amount: 200000, date: '2026-11-06', method: 'Перевод', category: 'Обучение', note: ''});
  const rows = mergeSplit(s.ledger.filter(l => l.type === 'payment'));
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].amount, rows[0].parts], [1500000, {'Наличные': 1000000, 'Карта': 500000}]);
  assert.deepEqual(rows[1].parts, {'Перевод': 200000});
});
