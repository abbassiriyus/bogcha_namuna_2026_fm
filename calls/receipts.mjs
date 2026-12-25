// Receipts through Telegram: a photo of a shop's receipt → Gemini reads it (date, shop, lines, total) → a plan for the app:
// one cash expense on the receipt's date for the whole sum, and a warehouse receipt for every line that is a product of the
// kindergarten (in the product's own unit: «Сариёг 300 г × 2» is 0.6 кг when butter is counted in кг, 2 when in шт).
// Lines that are not products of the warehouse stay in the expense only, unless the person asks to open them as new products.
import Anthropic from '@anthropic-ai/sdk';
import { geminiPost } from './ai.mjs';

// Claude reads receipts (user 25.12: «chekni AI o'qib yozib beradi, potverdit uchun Claude»); Gemini when there is no Claude key
// or the file is of a kind Claude does not take (HEIC).
export const RECEIPT_MODEL = 'claude-opus-5-5', RECEIPT_GEMINI = 'gemini-3.8-flash';
const CLAUDE_IMAGES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// the same units as the app's lib/units.ts: a unit → its kind and how many of the kind's base unit it holds
const MEASURE = { 'г': ['mass', 0.001], 'кг': ['mass', 1], 'мл': ['volume', 0.001], 'л': ['volume', 1] };
const round6 = (n) => Math.round(n * 1e6) / 1e6;
export function convert(amount, from, to) {
  if (from === to) return amount;
  const a = MEASURE[from], b = MEASURE[to];
  return a && b && a[0] === b[0] ? round6(amount * a[1] / b[1]) : undefined;
}
const UNIT_WORDS = { 'g': 'г', 'gr': 'г', 'гр': 'г', 'г': 'г', 'kg': 'кг', 'кг': 'кг', 'ml': 'мл', 'мл': 'мл', 'l': 'л', 'lt': 'л', 'л': 'л', 'шт': 'шт', 'dona': 'шт', 'pcs': 'шт', 'ta': 'шт' };
const unitWord = (u) => UNIT_WORDS[String(u ?? '').trim().toLowerCase().replace(/\.$/, '')] ?? '';
const num = (v) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const text = (v, max = 120) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (s) => text(s).toLowerCase().replace(/[’‘ʻʼ`]/g, "'").replace(/ё/g, 'е');

/** The products of the app under short codes (P1, P2 …): the AI matches lines to codes, never sees ids. */
export const productCodes = (products) => Object.fromEntries(products.map((p, i) => ['P' + (i + 1), p]));

export function receiptPrompt(ctx) {
  const codes = productCodes(ctx.products);
  const list = Object.entries(codes).map(([c, p]) => `${c}: ${p.name} [${p.unit || 'шт'}${p.pack ? `, упаковка ${p.pack} ${p.unit}` : ''}${p.store === 'household' ? ', хозтовар' : ''}]`).join('\n') || '(склад пуст)';
  return `Ты читаешь фотографию кассового чека магазина или рынка в Узбекистане (чек может быть на узбекском (латиница или кириллица) или русском, напечатан или написан от руки). Чек купил сотрудник детского сада «NAMUNA BABY».
Верни ТОЛЬКО JSON без пояснений и без markdown:
{"isReceipt": true|false, "date": "YYYY-MM-DD" или "", "shop": "название магазина/продавца" или "", "fiscal": "фискальный признак / номер чека" или "", "total": итоговая сумма к оплате в сумах (число),
 "category": одна из категорий расходов ниже,
 "items": [{"name": "название строки как в чеке", "count": количество из чека (число: штуки, или вес в кг для весового товара), "packAmount": вес/объём ОДНОЙ штуки если указан в названии (например 300 для «Сариёг 300г»), иначе 0, "packUnit": "г"|"кг"|"мл"|"л"|"шт"|"" — единица packAmount; для весового товара (яблоки 1,25 кг) count=1.25, packAmount=1, packUnit="кг",
   "sum": сумма строки в сумах (число), "product": код товара склада ниже, если это тот же товар (по смыслу, на любом языке: «Сариёг», «Сарёг», «масло сливочное», «sariyog'» — одно и то же), иначе "",
   "stockable": true если это продукт питания или хозтовар для склада сада; false для пакета, услуги, доставки, скидки,
   "newName": короткое понятное название товара для склада без веса и бренда-мусора, на языке чека (например «Сариёг»), "newUnit": "кг"|"л"|"шт" — в чём удобно вести его остаток (масло, мука, крупа, мясо, сахар — кг; молоко, масло растительное — л; яйца, хлеб, хозтовары поштучно — шт), "store": "food"|"household"}]}
Правила: суммы — целые сумы без копеек и пробелов (12 500,00 → 12500). Если в строке «2 x 16000 = 32000» — count=2, sum=32000. Скидку строкой не добавляй, а учти в total (total — то, что заплачено). Дата чека — дата покупки; год из 2 цифр (25.12.26) — 2026. Если на фото не чек — isReceipt=false.
Сегодня ${ctx.today}.
Категории расходов: ${(ctx.categories ?? []).join(', ')}. Продукты питания — «Продукты»; моющие, хозяйственное — «Хозтовары».
Товары склада:
${list}`;
}

/** The photo is read (Claude, else Gemini); the answer is cleaned into {isReceipt, date, shop, fiscal, total, category, items[]}. */
export async function readReceipt(keys, image, mime, ctx) {
  if (keys.claude && (CLAUDE_IMAGES.includes(mime) || mime === 'application/pdf')) return claudeReceipt(keys.claude, image, mime, ctx);
  if (keys.gemini) return geminiReceipt(keys.gemini, image, mime, ctx);
  return { ok: false, status: 400, error: 'AI kaliti (Claude yoki Gemini) sozlanmagan' };
}
async function claudeReceipt(key, image, mime, ctx) {
  const client = new Anthropic({ apiKey: key, maxRetries: 2, timeout: 180_000 });
  const file = mime === 'application/pdf' ? { type: 'document', source: { type: 'base64', media_type: mime, data: image } } : { type: 'image', source: { type: 'base64', media_type: mime, data: image } };
  try {
    const r = await client.beta.messages.create({
      model: RECEIPT_MODEL, max_tokens: 16000,
      output_config: { effort: 'medium' },
      // a decline by the safety classifiers is retried on a fallback model inside the same call
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      messages: [{ role: 'user', content: [file, { type: 'text', text: receiptPrompt(ctx) }] }],
    });
    const u = r.usage, spent = { model: RECEIPT_MODEL, tin: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), tout: u.output_tokens };
    if (r.stop_reason === 'refusal') return { ok: false, status: 200, error: 'Claude chekni o‘qishdan bosh tortdi', ...spent };
    if (r.stop_reason === 'max_tokens') return { ok: false, status: 200, error: 'Claude javobi juda uzun chiqdi', ...spent };
    const text = r.content.map((b) => (b.type === 'text' ? b.text : '')).join(''), from = text.indexOf('{'), to = text.lastIndexOf('}');
    let j = null;
    try { j = from >= 0 && to > from ? JSON.parse(text.slice(from, to + 1)) : null; } catch {}
    if (!j || typeof j !== 'object') return { ok: false, status: 502, error: 'AI chekni o‘qiy olmadi — rasmni yana yuboring', ...spent };
    return { ok: true, receipt: cleanReceipt(j), ...spent };
  } catch (e) {
    const why = e instanceof Anthropic.AuthenticationError ? 'Claude kaliti qabul qilinmadi' : e instanceof Anthropic.RateLimitError ? 'Claude: so‘rovlar ko‘p yoki hisobda mablag‘ yo‘q'
      : e instanceof Anthropic.APIConnectionError ? 'Claude bilan aloqa yo‘q' : e instanceof Anthropic.APIError ? `Claude so‘rovni qabul qilmadi (${e.status ?? '?'})` : 'Claude: ' + String(e?.message ?? e).slice(0, 160);
    return { ok: false, status: e instanceof Anthropic.APIError ? Number(e.status ?? 0) : 0, error: why };
  }
}
async function geminiReceipt(key, image, mime, ctx) {
  const r = await geminiPost(key, RECEIPT_GEMINI, JSON.stringify({
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data: image } }, { text: receiptPrompt(ctx) }] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 8000, responseMimeType: 'application/json' },
  }), 120_000);
  if (!r.ok) return r;
  const raw = (r.data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim(), u = r.data.usageMetadata ?? {};
  let j = null;
  try { j = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch {}
  if (!j || typeof j !== 'object') return { ok: false, status: 502, error: 'AI chekni o‘qiy olmadi — rasmni yana yuboring' };
  return { ok: true, receipt: cleanReceipt(j), model: RECEIPT_GEMINI, tin: Number(u.promptTokenCount ?? 0), tout: Number(u.candidatesTokenCount ?? 0) + Number(u.thoughtsTokenCount ?? 0) };
}

export function cleanReceipt(j) {
  const items = (Array.isArray(j.items) ? j.items : []).slice(0, 60).map((it) => ({
    name: text(it?.name, 120), count: num(it?.count) > 0 ? num(it.count) : 1, packAmount: Math.max(0, num(it?.packAmount)), packUnit: unitWord(it?.packUnit),
    sum: Math.max(0, Math.round(num(it?.sum))), product: /^P\d{1,4}$/.test(String(it?.product ?? '').trim()) ? String(it.product).trim() : '',
    stockable: it?.stockable !== false, newName: text(it?.newName || it?.name, 60), newUnit: ['кг', 'л', 'шт'].includes(it?.newUnit) ? it.newUnit : 'шт', store: it?.store === 'household' ? 'household' : 'food',
  })).filter((it) => it.name && it.sum > 0);
  return { isReceipt: j.isReceipt !== false && items.length > 0, date: /^\d{4}-\d\d-\d\d$/.test(String(j.date ?? '')) ? j.date : '', shop: text(j.shop, 80), fiscal: text(j.fiscal, 40),
    total: Math.max(0, Math.round(num(j.total))), category: text(j.category, 60), items };
}

const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400e3);
/** How much of a product a receipt line is, in the product's unit, and how it was bought (packs) when that differs. */
export function lineQty(item, product) {
  const unit = product.unit || 'шт', count = item.count;
  if (item.packAmount > 0 && item.packUnit) {
    const per = convert(item.packAmount, item.packUnit, unit);
    // packs are remembered for weighed units only: «2 × 300 г»; ten eggs are just 10 шт
    if (per !== undefined && per > 0) return per === 1 || !MEASURE[unit] ? { qty: round6(count * per) } : { qty: round6(count * per), entered: { qty: count, key: 'pack', factor: per } };
  }
  if (MEASURE[unit] && Number(product.pack) > 0 && (!item.packUnit || item.packUnit === 'шт')) return { qty: round6(count * product.pack), entered: { qty: count, key: 'pack', factor: Number(product.pack) } };
  if (!MEASURE[unit] && !MEASURE[item.packUnit]) return { qty: round6(item.packUnit === 'шт' && item.packAmount > 0 ? count * item.packAmount : count) };
  if (!MEASURE[unit]) return { qty: round6(count) }; // butter counted in pieces: «300 г × 2» is 2 pieces
  return null;
}

/**
 * The receipt → the app's actions (ids fixed by the draft, so a second tap changes nothing) and the lines for the message.
 * withNew: lines that are no product of the warehouse are opened as new products and taken in.
 */
export function planReceipt(rc, ctx, { draftId, who, withNew = false }) {
  const codes = productCodes(ctx.products), warnings = [], stock = [], newOnes = [], onlyExpense = [], actions = [];
  let date = rc.date;
  if (!date || date > ctx.today || days(ctx.today, date) > 90) { if (date) warnings.push(`Chekdagi sana (${date}) to‘g‘ri kelmadi — bugungi sana qo‘yildi`); else warnings.push('Chekdan sana o‘qilmadi — bugungi sana qo‘yildi'); date = ctx.today; }
  if ((ctx.closed ?? []).includes(date.slice(0, 7))) warnings.push(`${date.slice(0, 7)} oyi yopilgan: dasturda oyni ochmaguncha kiritilmaydi`);
  const itemsSum = rc.items.reduce((v, it) => v + it.sum, 0), total = rc.total > 0 ? rc.total : itemsSum;
  if (rc.total > 0 && Math.abs(itemsSum - rc.total) > Math.max(1000, rc.total * 0.02)) warnings.push(`Qatorlar yig‘indisi ${money(itemsSum)}, chek jami ${money(rc.total)} — xarajatga chek jami yoziladi`);
  const category = (ctx.categories ?? []).find((c) => fold(c) === fold(rc.category)) ?? 'Продукты';
  const shop = rc.shop || 'chek', note = `Чек ${shop} ${date.split('-').reverse().join('.')}`;
  const right = (store) => ctx.rights?.[store === 'household' ? 'supplies' : 'stock'];
  const created = new Map();
  let n = 0;
  const take = (product, item, q) => {
    const sum = item.sum;
    actions.push({ id: `rcpt-${draftId}-${++n}`, type: 'stock', payload: { productId: product.id, kind: 'in', qty: q.qty, price: sum / q.qty, sum, date, note, ...(q.entered ? { entered: q.entered } : {}) } });
    stock.push({ name: product.name, amount: amountText(product, q), sum, isNew: !ctx.products.includes(product), productId: product.id, qty: q.qty, ...(q.entered ? { entered: q.entered } : {}) });
  };
  for (const item of rc.items) {
    const product = item.productId ? ctx.products.find((p) => p.id === item.productId) : item.product ? codes[item.product] : undefined;
    if (item.productId && !product) { onlyExpense.push({ name: item.name, sum: item.sum, why: 'mahsulot omborda topilmadi' }); continue; }
    if (product) {
      if (!right(product.store)) { onlyExpense.push({ name: item.name, sum: item.sum, why: 'omborga yozish huquqi yo‘q' }); continue; }
      const q = item.productId ? (item.qty > 0 ? { qty: round6(item.qty), ...(item.entered ? { entered: item.entered } : {}) } : null) : lineQty(item, product);
      if (!q || !(q.qty > 0)) { onlyExpense.push({ name: item.name, sum: item.sum, why: `${product.name}: miqdorni ${product.unit} ga aylantirib bo‘lmadi` }); continue; }
      take(product, item, q);
    } else if (withNew && item.stockable && item.newName && right(item.store)) {
      const key = fold(item.newName);
      let p = created.get(key) ?? ctx.products.find((x) => fold(x.name) === key);
      if (!p) {
        const per = item.packAmount > 0 ? convert(item.packAmount, item.packUnit, item.newUnit) : undefined;
        p = { id: `rcpt-${draftId}-p${created.size + 1}`, name: item.newName, unit: item.newUnit, store: item.store, ...(per && per !== 1 && MEASURE[item.newUnit] ? { pack: per } : {}) };
        created.set(key, p);
        actions.push({ id: `rcpt-${draftId}-${++n}`, type: 'save', payload: { entity: 'products', row: { id: p.id, name: p.name, unit: p.unit, minimum: 0, ...(p.store === 'household' ? { store: 'household' } : {}), ...(p.pack ? { pack: p.pack } : {}) } } });
        newOnes.push(p.name);
      }
      const q = lineQty(item, p);
      if (q && q.qty > 0) take(p, item, q); else onlyExpense.push({ name: item.name, sum: item.sum, why: 'miqdor aylanmadi' });
    } else onlyExpense.push({ name: item.name, sum: item.sum, why: item.stockable ? '' : 'ombor uchun emas' });
  }
  actions.unshift({ id: `rcpt-${draftId}-0`, type: 'ledger', payload: { type: 'expense', amount: total, date, method: 'Наличные', category, note: `Чек: ${shop}${rc.fiscal ? ', № ' + rc.fiscal : ''} · Telegram-бот (${who})`.slice(0, 1000) } });
  const canNew = !withNew && rc.items.some((it) => !it.product && it.stockable && it.newName && right(it.store));
  return { date, total, category, shop, stock, onlyExpense, newOnes, warnings, actions, canNew };
}

export const money = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const plain = (n) => String(round6(n)).replace('.', ',');
function amountText(product, q) {
  const unit = product.unit || 'шт', small = unit === 'кг' ? 'г' : unit === 'л' ? 'мл' : '';
  const base = small && q.qty < 1 ? `${plain(q.qty * 1000)} ${small}` : `${plain(q.qty)} ${unit}`;
  if (!q.entered) return base;
  const per = q.entered.factor, perText = small && per < 1 ? `${plain(per * 1000)} ${small}` : `${plain(per)} ${unit}`;
  return `${plain(q.entered.qty)} × ${perText} = ${base}`;
}

/** The message under the photo: what will be written where. */
export function planText(plan, { done = false, duplicate = '' } = {}) {
  const d = plan.date.split('-').reverse().join('.');
  const out = [`🧾 ${plan.shop} · ${d}`, `${done ? '✅ Kiritildi' : 'Kiritiladi'}: xarajat ${money(plan.total)} so‘m («${plan.category}», naqd), sana ${d}`];
  if (plan.stock.length) out.push('', `📦 Omborga kirim (${plan.stock.length}):`, ...plan.stock.map((l) => `• ${l.name}${l.isNew ? ' (yangi)' : ''} — ${l.amount} — ${money(l.sum)}`));
  if (plan.onlyExpense.length) out.push('', 'Faqat xarajatda (omborda yo‘q):', ...plan.onlyExpense.map((l) => `• ${l.name} — ${money(l.sum)}${l.why ? ` (${l.why})` : ''}`));
  if (plan.warnings.length) out.push('', ...plan.warnings.map((w) => '⚠️ ' + w));
  if (duplicate) out.push('', `⚠️ Bu chek ${duplicate} kiritilgan. Yana kiritilsa, ikki marta yoziladi.`);
  return out.join('\n').slice(0, 3900);
}

/** One key per receipt, to notice the same receipt sent twice. */
export const receiptKey = (rc) => [rc.date, rc.total, fold(rc.shop), fold(rc.fiscal)].join('|');
