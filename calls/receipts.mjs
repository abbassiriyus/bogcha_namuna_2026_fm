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

export function receiptPrompt(ctx, pictures = 1) {
  const codes = productCodes(ctx.products);
  const list = Object.entries(codes).map(([c, p]) => `${c}: ${p.name} [${p.unit || 'шт'}${p.pack ? `, упаковка ${p.pack} ${p.unit}` : ''}${p.store === 'household' ? ', хозтовар' : ''}]`).join('\n') || '(склад пуст)';
  const many = pictures > 1
    ? `Тебе прислали ${pictures} фотографий одним сообщением, по порядку (фото 1 … фото ${pictures}).`
    : 'Тебе прислали одну фотографию.';
  return `Ты читаешь фотографии кассовых чеков магазинов и рынков в Узбекистане (чек может быть на узбекском (латиница или кириллица) или русском, напечатан или написан от руки). Чеки купили сотрудники детского сада «NAMUNA BABY». ${many}
Как бывает (так же, как в боте чеков клиники):
- На одной фотографии может лежать НЕСКОЛЬКО чеков рядом на столе — каждый чек отдельно (слева направо, сверху вниз), строки двух чеков никогда не смешивай.
- Несколько фотографий одним сообщением — чаще всего ОДИН длинный чек, снятый частями сверху вниз (части немного заходят друг на друга): собери их в один чек — магазин из первой части, строки по порядку, итог и фискальные данные из последней; строка, видная на двух частях (нахлёст: то же название, количество и сумма в конце одной части и в начале следующей), берётся ОДИН раз.
- Фотографии, где явно разные чеки (другой магазин, другой итог или номер), — отдельные чеки. Если на каждой фотографии одинаково лежат N длинных чеков рядом (сначала верхние половины, потом нижние), k-й слева на каждой фото — части одного чека.
- Если части не хватает (нет итога ни на одной фото), всё равно прочитай что видно и напиши об этом в "unclear".
Перед ответом сложи суммы строк каждого чека: они должны дать итог (скидка — минус). Если не сходится — посмотри ещё раз, не пропустил ли строку. Никогда не придумывай цифры.
Верни ТОЛЬКО JSON без пояснений и без markdown:
{"receipts": [ ...каждый найденный чек... ], "problem": "" или коротко по-узбекски (латиница), что мешает прочитать: "rasm xira", "chek juda uzoqdan olingan", "chekning pastki qismi kesilgan"}
Каждый чек:
{"isReceipt": true|false, "pictures": [номера фото, на которых этот чек, например [1,2]], "where": "" если на фото один чек, иначе где он по-узбекски коротко: "chapdan 1-chi", "o‘ngda",
 "unclear": [места, которые ты не прочитал уверенно, по-узбекски коротко: "5-qator summasi", "jami summa", "chek sanasi"; [] если всё уверенно],
 "date": "YYYY-MM-DD" или "", "shop": "название магазина/продавца" или "", "fiscal": "фискальный признак / номер чека" или "", "total": итоговая сумма к оплате в сумах (число),
 "category": одна из категорий расходов ниже,
 "items": [{"name": "название строки как в чеке", "count": количество из чека (число: штуки, или вес в кг для весового товара), "packAmount": вес/объём ОДНОЙ штуки если указан в названии (например 300 для «Сариёг 300г»), иначе 0, "packUnit": "г"|"кг"|"мл"|"л"|"шт"|"" — единица packAmount; для весового товара (яблоки 1,25 кг) count=1.25, packAmount=1, packUnit="кг",
   "sum": сумма строки в сумах (число), "product": код товара склада ниже, если это тот же товар (по смыслу, на любом языке: «Сариёг», «Сарёг», «масло сливочное», «sariyog'» — одно и то же), иначе "",
   "stockable": true если это продукт питания или хозтовар для склада сада; false для пакета, услуги, доставки, скидки,
   "newName": короткое понятное название товара для склада без веса и бренда-мусора, на языке чека (например «Сариёг»), "newUnit": "кг"|"л"|"шт" — в чём удобно вести его остаток (масло, мука, крупа, мясо, сахар — кг; молоко, масло растительное — л; яйца, хлеб, хозтовары поштучно — шт), "store": "food"|"household"}]}
Правила: суммы — целые сумы без копеек и пробелов (12 500,00 → 12500). Если в строке «2 x 16000 = 32000» — count=2, sum=32000. Скидку строкой не добавляй, а учти в total (total — то, что заплачено). Дата чека — дата покупки; год из 2 цифр (25.12.26) — 2026. Если на фото нет чека — "receipts": [].
Сегодня ${ctx.today}.
Категории расходов: ${(ctx.categories ?? []).join(', ')}. Продукты питания — «Продукты»; моющие, хозяйственное — «Хозтовары».
Товары склада:
${list}`;
}

/**
 * The photos sent together (one, or a Telegram album) are read in one call (Claude, else Gemini): every receipt found —
 * several lying side by side on one photo, or one long receipt photographed in parts — cleaned into
 * {isReceipt, pictures[], where, unclear[], date, shop, fiscal, total, category, items[]}.
 * files: [{data: base64, mime}] in the order sent.
 */
export async function readReceipts(keys, files, ctx) {
  if (keys.claude && files.every((f) => CLAUDE_IMAGES.includes(f.mime) || f.mime === 'application/pdf')) return claudeReceipts(keys.claude, files, ctx);
  if (keys.gemini) return geminiReceipts(keys.gemini, files, ctx);
  return { ok: false, status: 400, error: 'AI kaliti (Claude yoki Gemini) sozlanmagan' };
}
/** The answer → the receipts on the photos (an old-style single receipt is taken too). */
export function cleanReading(j, pictures = 1) {
  const list = Array.isArray(j?.receipts) ? j.receipts : j && typeof j === 'object' && Array.isArray(j.items) ? [j] : [];
  const receipts = list.slice(0, 12).map((x) => cleanReceipt(x ?? {}, pictures)).filter((x) => x.isReceipt);
  return { receipts, problem: text(j?.problem, 200) };
}
async function claudeReceipts(key, files, ctx) {
  const client = new Anthropic({ apiKey: key, maxRetries: 2, timeout: 300_000 });
  const blocks = files.flatMap(({ data, mime }, i) => [
    ...(files.length > 1 ? [{ type: 'text', text: `Фото ${i + 1}:` }] : []),
    mime === 'application/pdf' ? { type: 'document', source: { type: 'base64', media_type: mime, data } } : { type: 'image', source: { type: 'base64', media_type: mime, data } },
  ]);
  try {
    // streamed: a long receipt in parts can be a long answer
    const r = await client.beta.messages.stream({
      model: RECEIPT_MODEL, max_tokens: 32000,
      output_config: { effort: 'medium' },
      // a decline by the safety classifiers is retried on a fallback model inside the same call
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      messages: [{ role: 'user', content: [...blocks, { type: 'text', text: receiptPrompt(ctx, files.length) }] }],
    }).finalMessage();
    const u = r.usage, spent = { model: RECEIPT_MODEL, tin: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), tout: u.output_tokens };
    if (r.stop_reason === 'refusal') return { ok: false, status: 200, error: 'Claude chekni o‘qishdan bosh tortdi', ...spent };
    if (r.stop_reason === 'max_tokens') return { ok: false, status: 200, error: 'Claude javobi juda uzun chiqdi', ...spent };
    const text = r.content.map((b) => (b.type === 'text' ? b.text : '')).join(''), from = text.indexOf('{'), to = text.lastIndexOf('}');
    let j = null;
    try { j = from >= 0 && to > from ? JSON.parse(text.slice(from, to + 1)) : null; } catch {}
    if (!j || typeof j !== 'object') return { ok: false, status: 502, error: 'AI chekni o‘qiy olmadi — rasmni yana yuboring', ...spent };
    return { ok: true, ...cleanReading(j, files.length), ...spent };
  } catch (e) {
    const why = e instanceof Anthropic.AuthenticationError ? 'Claude kaliti qabul qilinmadi' : e instanceof Anthropic.RateLimitError ? 'Claude: so‘rovlar ko‘p yoki hisobda mablag‘ yo‘q'
      : e instanceof Anthropic.APIConnectionError ? 'Claude bilan aloqa yo‘q' : e instanceof Anthropic.APIError ? `Claude so‘rovni qabul qilmadi (${e.status ?? '?'})` : 'Claude: ' + String(e?.message ?? e).slice(0, 160);
    return { ok: false, status: e instanceof Anthropic.APIError ? Number(e.status ?? 0) : 0, error: why };
  }
}
async function geminiReceipts(key, files, ctx) {
  const parts = files.flatMap(({ data, mime }, i) => [...(files.length > 1 ? [{ text: `Фото ${i + 1}:` }] : []), { inline_data: { mime_type: mime, data } }]);
  const r = await geminiPost(key, RECEIPT_GEMINI, JSON.stringify({
    contents: [{ role: 'user', parts: [...parts, { text: receiptPrompt(ctx, files.length) }] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 30000, responseMimeType: 'application/json' },
  }), 180_000);
  if (!r.ok) return r;
  const raw = (r.data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim(), u = r.data.usageMetadata ?? {};
  let j = null;
  try { j = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch {}
  if (!j || typeof j !== 'object') return { ok: false, status: 502, error: 'AI chekni o‘qiy olmadi — rasmni yana yuboring' };
  return { ok: true, ...cleanReading(j, files.length), model: RECEIPT_GEMINI, tin: Number(u.promptTokenCount ?? 0), tout: Number(u.candidatesTokenCount ?? 0) + Number(u.thoughtsTokenCount ?? 0) };
}

export function cleanReceipt(j, pictures = 1) {
  const items = (Array.isArray(j.items) ? j.items : []).slice(0, 150).map((it) => ({
    name: text(it?.name, 120), count: num(it?.count) > 0 ? num(it.count) : 1, packAmount: Math.max(0, num(it?.packAmount)), packUnit: unitWord(it?.packUnit),
    sum: Math.max(0, Math.round(num(it?.sum))), product: /^P\d{1,4}$/.test(String(it?.product ?? '').trim()) ? String(it.product).trim() : '',
    stockable: it?.stockable !== false, newName: text(it?.newName || it?.name, 60), newUnit: ['кг', 'л', 'шт'].includes(it?.newUnit) ? it.newUnit : 'шт', store: it?.store === 'household' ? 'household' : 'food',
  })).filter((it) => it.name && it.sum > 0);
  const pics = [...new Set((Array.isArray(j.pictures) ? j.pictures : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= pictures))].sort((a, b) => a - b);
  return { isReceipt: j.isReceipt !== false && items.length > 0, pictures: pics.length ? pics : Array.from({ length: pictures }, (_, i) => i + 1), where: text(j.where, 40),
    unclear: (Array.isArray(j.unclear) ? j.unclear : []).map((u) => text(u, 60)).filter(Boolean).slice(0, 8), date: /^\d{4}-\d\d-\d\d$/.test(String(j.date ?? '')) ? j.date : '', shop: text(j.shop, 80), fiscal: text(j.fiscal, 40),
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
  if (rc.unclear?.length) warnings.push(`AI aniq o‘qiy olmagan joylar: ${rc.unclear.join(', ')} — rasmdan tekshiring`);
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

/**
 * One key per receipt, to notice the same receipt sent twice: its date, total and shop. The receipt number is left out —
 * the AI takes it from «Чек №» on one photo and from «ФП» on another (seen 25.12 with the same receipt photographed twice).
 */
export const receiptKey = (rc) => [rc.date, rc.total, fold(rc.shop)].join('|');
