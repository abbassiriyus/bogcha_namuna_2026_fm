import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanReading, cleanReceipt, lineQty, planReceipt, planText, receiptPrompt } from './receipts.mjs';

const ctx = {
  today: '2026-12-25', closed: ['2026-11'], categories: ['Продукты', 'Хозтовары', 'Прочее'],
  rights: { expenses: true, stock: true, supplies: false },
  products: [
    { id: 'butter-kg', name: 'Сарёг', unit: 'кг', pack: 0.3, store: 'food' },
    { id: 'apples', name: 'Олма', unit: 'кг', store: 'food' },
    { id: 'eggs', name: 'Tuxum', unit: 'шт', store: 'food' },
    { id: 'cheese-pcs', name: 'Пишлок', unit: 'шт', store: 'food' },
    { id: 'soap', name: 'Мыло', unit: 'шт', store: 'household' },
  ],
};
const receipt = (over = {}) => cleanReceipt({
  isReceipt: true, date: '2026-12-24', shop: 'Korzinka', fiscal: 'FP 123', total: 98000, category: 'Продукты',
  items: [
    { name: 'Сариёг 72,5% 300г', count: 2, packAmount: 300, packUnit: 'г', sum: 32000, product: 'P1', stockable: true },
    { name: 'Олма', count: 1.25, packAmount: 1, packUnit: 'кг', sum: 25000, product: 'P2' },
    { name: 'Тухум 10 та', count: 1, packAmount: 10, packUnit: 'шт', sum: 15000, product: 'P3' },
    { name: 'Пишлок 200г', count: 1, packAmount: 200, packUnit: 'г', sum: 14000, product: 'P4' },
    { name: 'Совун', count: 1, sum: 5000, product: 'P5' },
    { name: 'Пакет', count: 1, sum: 500, stockable: false },
    { name: 'Нон', count: 2, sum: 6500, product: '', stockable: true, newName: 'Нон', newUnit: 'шт' },
  ],
  ...over,
});

test('a line becomes the product’s own unit: grams of butter in kg, weighed apples, eggs by ten, cheese counted in pieces', () => {
  const [butter, apples, eggs, cheese] = receipt().items;
  assert.deepEqual(lineQty(butter, ctx.products[0]), { qty: 0.6, entered: { qty: 2, key: 'pack', factor: 0.3 } });
  assert.deepEqual(lineQty(apples, ctx.products[1]), { qty: 1.25 });
  assert.deepEqual(lineQty(eggs, ctx.products[2]), { qty: 10 });
  assert.deepEqual(lineQty(cheese, ctx.products[3]), { qty: 1 });
  // «Сариёг × 3» without grams: the product's own pack
  assert.deepEqual(lineQty({ count: 3, packAmount: 0, packUnit: '' }, ctx.products[0]), { qty: 0.9, entered: { qty: 3, key: 'pack', factor: 0.3 } });
  // a litre can not be a kilogram
  assert.equal(lineQty({ count: 1, packAmount: 1, packUnit: 'л' }, ctx.products[1]), null);
});

test('the plan: one cash expense for the receipt total on its date, warehouse receipts with the money of each line', () => {
  const plan = planReceipt(receipt(), ctx, { draftId: 'abcdef0123', who: 'Kassir' });
  const [expense, ...rest] = plan.actions;
  assert.deepEqual(expense, { id: 'rcpt-abcdef0123-0', type: 'ledger', payload: { type: 'expense', amount: 98000, date: '2026-12-24', method: 'Наличные', category: 'Продукты', note: 'Чек: Korzinka, № FP 123 · Telegram-бот (Kassir)' } });
  assert.deepEqual(rest.map((a) => [a.type, a.payload.productId, a.payload.qty, a.payload.sum]), [['stock', 'butter-kg', 0.6, 32000], ['stock', 'apples', 1.25, 25000], ['stock', 'eggs', 10, 15000], ['stock', 'cheese-pcs', 1, 14000]]);
  for (const a of rest) assert.ok(Math.abs(a.payload.qty * a.payload.price - a.payload.sum) < 1e-6);
  assert.equal(rest[0].payload.note, 'Чек Korzinka 24.12.2026');
  // soap: no right to the household warehouse; the bag is not for the warehouse; bread is not a product yet
  assert.deepEqual(plan.onlyExpense.map((l) => l.name), ['Совун', 'Пакет', 'Нон']);
  assert.equal(plan.canNew, true);
  assert.equal(new Set(plan.actions.map((a) => a.id)).size, plan.actions.length);
  const text = planText(plan);
  assert.match(text, /Сарёг — 2 × 300 г = 600 г — 32 000/);
  assert.match(text, /xarajat 98 000 so‘m/);
});

test('with new products: bread is opened and taken in, the same ids on a second tap', () => {
  const a = planReceipt(receipt(), ctx, { draftId: 'abcdef0123', who: 'X', withNew: true });
  const b = planReceipt(receipt(), ctx, { draftId: 'abcdef0123', who: 'X', withNew: true });
  assert.deepEqual(a.actions, b.actions);
  const save = a.actions.find((x) => x.type === 'save');
  assert.deepEqual(save.payload, { entity: 'products', row: { id: 'rcpt-abcdef0123-p1', name: 'Нон', unit: 'шт', minimum: 0 } });
  const bread = a.actions.find((x) => x.type === 'stock' && x.payload.productId === 'rcpt-abcdef0123-p1');
  assert.equal(bread.payload.qty, 2);
  assert.equal(a.canNew, false);
});

test('a date that can not be the purchase day becomes today, a closed month and an odd total are told', () => {
  let plan = planReceipt(receipt({ date: '2027-01-05' }), ctx, { draftId: 'a1', who: 'X' });
  assert.equal(plan.date, '2026-12-25');
  assert.match(plan.warnings[0], /bugungi sana/);
  plan = planReceipt(receipt({ date: '2026-11-20' }), ctx, { draftId: 'a1', who: 'X' });
  assert.match(plan.warnings.join(' '), /yopilgan/);
  plan = planReceipt(receipt({ total: 0 }), ctx, { draftId: 'a1', who: 'X' });
  assert.equal(plan.total, 98000);
  plan = planReceipt(receipt({ total: 150000 }), ctx, { draftId: 'a1', who: 'X' });
  assert.equal(plan.total, 150000);
  assert.match(plan.warnings.join(' '), /yig‘indisi 98 000/);
});

test('what the AI says is cleaned: sums with spaces and commas, unknown codes, empty lines', () => {
  const r = cleanReceipt({ date: '25.12.2026', total: '98 000,00', items: [{ name: 'A', count: '2', sum: '12 500,00', product: 'X9', packUnit: 'gr', packAmount: '300' }, { name: '', sum: 100 }, { name: 'B', sum: 0 }] });
  assert.equal(r.date, '');
  assert.equal(r.total, 98000);
  assert.deepEqual(r.items.map((i) => [i.name, i.count, i.sum, i.product, i.packUnit, i.packAmount]), [['A', 2, 12500, '', 'г', 300]]);
  assert.equal(cleanReceipt({ isReceipt: true, items: [] }).isReceipt, false);
});

test('the AI gets product names under codes, never their ids', () => {
  const prompt = receiptPrompt(ctx);
  assert.match(prompt, /P1: Сарёг \[кг, упаковка 0.3 кг\]/);
  assert.ok(!prompt.includes('butter-kg'));
});

test('lines typed by hand name the product by id with the amount in its unit; a name alone stays in the expense', () => {
  const rc = { isReceipt: true, date: '2026-12-24', shop: 'Bozor', fiscal: '', total: 47000, category: 'Продукты', items: [
    { name: 'Сарёг', sum: 32000, count: 1, productId: 'butter-kg', qty: 0.6, entered: { qty: 2, key: 'pack', factor: 0.3 }, stockable: true },
    { name: 'Мыло', sum: 5000, count: 1, productId: 'soap', qty: 1, stockable: true },
    { name: 'Олма', sum: 10000, count: 1, productId: 'gone', qty: 1, stockable: true },
    { name: 'Такси', sum: 0, count: 1, stockable: false },
  ] };
  const plan = planReceipt(rc, ctx, { draftId: 'ffeeddccbb', who: 'X' });
  const stock = plan.actions.filter((a) => a.type === 'stock');
  assert.deepEqual(stock.map((a) => [a.payload.productId, a.payload.qty, a.payload.sum, a.payload.entered?.qty]), [['butter-kg', 0.6, 32000, 2]]);
  assert.deepEqual(plan.onlyExpense.map((l) => [l.name, l.why]), [['Мыло', 'omborga yozish huquqi yo‘q'], ['Олма', 'mahsulot omborda topilmadi'], ['Такси', 'ombor uchun emas']]);
  assert.equal(plan.actions[0].payload.amount, 47000);
  assert.equal(plan.stock[0].productId, 'butter-kg');
});

test('photos sent together give every receipt found, each with its pictures and place; an old single answer still reads', () => {
  const two = cleanReading({ problem: ' rasm xira ', receipts: [
    { pictures: [1, 2, 9, 2], where: 'chapdan 1-chi', unclear: ['5-qator summasi', ''], date: '2026-12-24', total: 30000, items: [{ name: 'Guruch', count: 2, sum: 30000 }] },
    { pictures: [], date: '2026-12-24', total: 5000, items: [{ name: 'Non', sum: 5000 }] },
    { isReceipt: false, items: [{ name: 'X', sum: 1 }] },
    { items: [] },
  ] }, 3);
  assert.equal(two.receipts.length, 2);
  assert.deepEqual(two.receipts.map((r) => r.pictures), [[1, 2], [1, 2, 3]]);
  assert.equal(two.receipts[0].where, 'chapdan 1-chi');
  assert.deepEqual(two.receipts[0].unclear, ['5-qator summasi']);
  assert.equal(two.problem, 'rasm xira');
  const old = cleanReading({ date: '2026-12-24', total: 100, items: [{ name: 'A', sum: 100 }] });
  assert.deepEqual([old.receipts.length, old.receipts[0].pictures], [1, [1]]);
  assert.equal(cleanReading({ receipts: [] }).receipts.length, 0);
  assert.equal(cleanReading('nonsense').receipts.length, 0);
});

test('places the AI could not read for sure warn the person who confirms', () => {
  const rc = receipt({ unclear: ['jami summa', '3-qator'] });
  const plan = planReceipt(rc, ctx, { draftId: 'aabbccddee', who: 'X' });
  assert.ok(plan.warnings.some((w) => w.includes('jami summa, 3-qator')));
});

test('the prompt says how many photos came and how parts and side-by-side receipts are read', () => {
  const p = receiptPrompt(ctx, 3);
  assert.match(p, /3 фотографий/);
  assert.match(p, /ОДИН длинный чек/);
  assert.match(p, /НЕСКОЛЬКО чеков/);
  assert.match(receiptPrompt(ctx), /одну фотографию/);
});
