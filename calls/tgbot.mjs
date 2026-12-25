// The receipts bot in Telegram. Only chats linked to a login of the kindergarten are served: the employee presses «Подключить»
// on «Расходы и касса», gets a one-time code (15 minutes) and sends it to the bot (or opens the bot by the link with it). A photo
// of a receipt from a linked chat is read by Gemini (receipts.mjs); the bot shows what it will write and writes it only after
// «✅ Kiritish», as that employee and with that employee's rights in the app. Nothing of this goes to the AI but the photo and
// the names of the warehouse's products.
import crypto from 'node:crypto';
import { readReceipt, planReceipt, planText, receiptKey, RECEIPT_MODEL } from './receipts.mjs';

const CODE_MINUTES = 15, DRAFT_DAYS = 3, MAX_FILE = 15 * 1024 * 1024;
const HELP = 'Chek rasmini yuboring — sanasi, mahsulotlari va summasini o‘qib, xarajatga va omborga kiritishni taklif qilaman.\n/chiqish — botdan uzilish';
const STRANGER = 'Bu bot NAMUNA BABY xodimlari uchun. Ulanish: dasturda «Расходы и касса» → «Чеки через Telegram» → «Подключить», keyin bu yerga kodni yuboring.';

export function receiptBot({ store, app, log, spend, cost, api = process.env.TG_API || 'https://api.telegram.org' }) {
  let token = '', me = null, running = false, error = '', loop = null, queue = Promise.resolve(), gen = 0, sweeping = null;
  const codes = new Map(), tries = new Map();
  const kvJson = (k, dflt) => { try { return JSON.parse(store.kv(k) || 'null') ?? dflt; } catch { return dflt; } };
  const links = () => kvJson('rcpt:links', {});
  const saveLinks = (l) => store.kv('rcpt:links', JSON.stringify(l));

  async function tg(method, body, timeoutMs = 30_000) {
    const r = await fetch(`${api}/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(timeoutMs) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw Object.assign(new Error(`Telegram ${method}: ${j.description ?? 'HTTP ' + r.status}`), { code: j.error_code ?? r.status });
    return j.result;
  }
  const say = (chat, text, extra = {}) => tg('sendMessage', { chat_id: chat, text, ...extra });
  const edit = (chat, id, text, extra = {}) => tg('editMessageText', { chat_id: chat, message_id: id, text, ...extra }).catch((e) => { if (!/not modified/.test(e.message)) throw e; });

  async function poll(mine) {
    // the place in the bot's queue is kept per bot, so a new token starts from that bot's own updates
    const at = 'rcpt:offset:' + me.id, live = () => running && mine === gen;
    let offset = Number(store.kv(at)) || 0, quiet = 0;
    while (live()) {
      try {
        const updates = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] }, 65_000);
        if (!live()) break; // stopped or replaced while waiting: these updates are the next loop's
        error = '';
        for (const u of updates) {
          offset = u.update_id + 1; store.kv(at, offset);
          queue = queue.then(() => handle(u)).catch((e) => log('receipts bot:', String(e.message).slice(0, 300)));
        }
      } catch (e) {
        if (!live()) break;
        error = e.code === 401 ? 'token noto‘g‘ri yoki bekor qilingan' : e.code === 409 ? 'boshqa joyda ham shu bot ishlayapti' : String(e.message).slice(0, 200);
        if (quiet++ % 20 === 0) log('receipts bot poll:', error);
        await new Promise((r) => setTimeout(r, e.code === 401 ? 600_000 : e.code === 409 ? 60_000 : 5_000));
      }
    }
  }

  async function handle(u) {
    if (u.callback_query) return answer(u.callback_query);
    const m = u.message;
    if (!m?.chat || m.chat.type !== 'private') return;
    const chat = String(m.chat.id), who = links()[chat], words = String(m.text ?? '').trim();
    const code = (/^\/start\s+(\d{6})$/.exec(words) ?? /^(\d{6})$/.exec(words))?.[1];
    if (code) return link(chat, code, m.from);
    if (!who) return say(chat, words.startsWith('/start') ? STRANGER : STRANGER);
    if (/^\/(chiqish|stop)\b/i.test(words)) { const l = links(); delete l[chat]; saveLinks(l); return say(chat, 'Botdan uzildingiz. Qayta ulanish uchun dasturdan yangi kod oling.'); }
    const photo = m.photo?.length ? m.photo.at(-1) : null;
    const doc = m.document && /^(image\/|application\/pdf)/.test(m.document.mime_type ?? '') ? m.document : null;
    if (photo || doc) return receipt(chat, who, photo ? { id: photo.file_id, size: photo.file_size, mime: 'image/jpeg' } : { id: doc.file_id, size: doc.file_size, mime: doc.mime_type });
    return say(chat, HELP);
  }

  async function link(chat, code, from) {
    const t = tries.get(chat) ?? { n: 0, at: Date.now() };
    if (Date.now() - t.at > 3600e3) { t.n = 0; t.at = Date.now(); }
    if (t.n >= 6) return say(chat, 'Juda ko‘p noto‘g‘ri kod. Bir soatdan keyin urinib ko‘ring.');
    const c = codes.get(code);
    if (!c || c.until < Date.now()) { t.n++; tries.set(chat, t); return say(chat, 'Kod noto‘g‘ri yoki eskirgan. Dasturdan yangi kod oling.'); }
    codes.delete(code);
    const l = links(); l[chat] = { ...c.person, name: c.name, tg: String(from?.username ?? from?.first_name ?? ''), at: new Date().toISOString() }; saveLinks(l);
    log('receipts bot: chat linked for', c.name);
    return say(chat, `✅ Ulandingiz: ${c.name}.\n\n${HELP}`);
  }

  async function receipt(chat, who, file) {
    if (file.size && file.size > MAX_FILE) return say(chat, 'Fayl juda katta (15 MB gacha).');
    const wait = await say(chat, '🔎 Chekni o‘qiyapman…');
    const fail = (text) => edit(chat, wait.message_id, '❌ ' + text);
    let ctx;
    try { ctx = await app.context(who); } catch (e) { return fail(e.status === 403 ? 'Dasturda sizga kirish berilmagan yoki o‘chirilgan.' : 'Dastur bilan aloqa yo‘q, keyinroq yuboring.'); }
    if (!ctx.rights.expenses) return fail('Sizda xarajat kiritish huquqi yo‘q.');
    const key = store.keys().gemini;
    if (!key) return fail('AI kaliti (Gemini) sozlanmagan: «Аудио-аналитика» → «Настройки».');
    let image;
    try {
      const f = await tg('getFile', { file_id: file.id });
      const r = await fetch(`${api}/file/bot${token}/${f.file_path}`, { signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      image = Buffer.from(await r.arrayBuffer());
      if (image.length > MAX_FILE) return fail('Fayl juda katta (15 MB gacha).');
    } catch (e) { log('receipts bot file:', e.message); return fail('Rasmni Telegramdan olib bo‘lmadi, yana yuboring.'); }
    const r = await readReceipt(key, image.toString('base64'), file.mime, ctx);
    if (r.tin || r.tout) spend(RECEIPT_MODEL, r.tin, r.tout, cost(RECEIPT_MODEL, r.tin, r.tout));
    if (!r.ok) return fail(r.error || 'AI javob bermadi, keyinroq yuboring.');
    if (!r.receipt.isReceipt) return fail('Bu rasmda chek topilmadi. Chekni to‘liq, tekis va yorug‘ joyda suratga oling.');
    const id = crypto.randomBytes(5).toString('hex'), plan = planReceipt(r.receipt, ctx, { draftId: id, who: who.name });
    const seen = store.kv('rcpt:seen:' + receiptKey(r.receipt));
    store.kv('rcpt:draft:' + id, JSON.stringify({ chat, person: { id: who.id, email: who.email }, name: who.name, receipt: r.receipt, at: Date.now(), msg: wait.message_id }));
    await edit(chat, wait.message_id, planText(plan, { duplicate: seen }), { reply_markup: buttons(id, plan) });
  }
  const buttons = (id, plan) => ({ inline_keyboard: [
    [{ text: '✅ Kiritish', callback_data: 'ok:' + id }, { text: '❌ Bekor', callback_data: 'no:' + id }],
    ...(plan.canNew ? [[{ text: '✅ Kiritish + yangilarini omborga ochish', callback_data: 'new:' + id }]] : []),
  ] });

  async function answer(q) {
    const [what, id] = String(q.data ?? '').split(':'), chat = String(q.message?.chat?.id ?? ''), who = links()[chat];
    const done = (text) => tg('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text } : {}) }).catch(() => {});
    const draft = /^[0-9a-f]{10}$/.test(id ?? '') ? JSON.parse(store.kv('rcpt:draft:' + id) || 'null') : null;
    if (!draft || draft.chat !== chat || !who || who.id !== draft.person.id) return done('Bu chek eskirgan — rasmni qayta yuboring');
    if (what === 'no') { store.kv('rcpt:draft:' + id, ''); await done('Bekor qilindi'); return edit(chat, q.message.message_id, '❌ Bekor qilindi. Chek kiritilmadi.'); }
    if (what !== 'ok' && what !== 'new') return done();
    await done('Kiritilmoqda…');
    let ctx, plan;
    try { ctx = await app.context(draft.person); plan = planReceipt(draft.receipt, ctx, { draftId: id, who: draft.name, withNew: what === 'new' }); }
    catch (e) { return say(chat, e.status === 403 ? '❌ Dasturda sizga kirish berilmagan.' : '❌ Dastur bilan aloqa yo‘q, tugmani keyinroq yana bosing.'); }
    const r = await app.apply(draft.person, plan.actions).catch((e) => ({ error: e.message }));
    if (!r.ok) return say(chat, '❌ Kiritilmadi: ' + (r.error || 'xato') + '\nTugmani yana bosish mumkin.');
    store.kv('rcpt:draft:' + id, '');
    store.kv('rcpt:seen:' + receiptKey(draft.receipt), new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 16).replace('T', ' '));
    log('receipts bot: receipt written by', draft.name, plan.total, 'sum,', plan.stock.length, 'stock lines');
    return edit(chat, q.message.message_id, planText(plan, { done: true }));
  }

  function forget() {
    // drafts older than three days are dropped, so an old message's buttons say «eskirgan»
    const old = Date.now() - DRAFT_DAYS * 86400e3;
    for (const { k, v } of store.db.prepare("SELECT k, v FROM kv WHERE k LIKE 'rcpt:draft:%'").all()) { try { if (!v || JSON.parse(v).at < old) store.db.prepare('DELETE FROM kv WHERE k=?').run(k); } catch { store.db.prepare('DELETE FROM kv WHERE k=?').run(k); } }
    for (const [c, v] of codes) if (v.until < Date.now()) codes.delete(c);
  }

  return {
    /** Starts with a token (checked by getMe); '' stops. Returns the bot's @name or throws. */
    async start(next) {
      running = false; error = ''; me = null; token = String(next ?? '').trim(); const mine = ++gen;
      loop = null;
      if (!token) return '';
      me = await tg('getMe');
      if (mine !== gen) return me.username;
      running = true; loop = poll(mine);
      sweeping ??= setInterval(forget, 3600e3); sweeping.unref?.();
      log('receipts bot on as @' + me.username);
      return me.username;
    },
    stop() { running = false; gen++; },
    info: () => ({ on: running, username: me?.username ?? '', error }),
    /** A one-time code for a signed-in employee to send to the bot. */
    linkCode(person, name) {
      for (const [c, v] of codes) if (v.person.id === person.id) codes.delete(c);
      let code;
      do code = String(crypto.randomInt(100000, 1000000)); while (codes.has(code));
      codes.set(code, { person: { id: person.id, email: person.email }, name, until: Date.now() + CODE_MINUTES * 60e3 });
      return { code, minutes: CODE_MINUTES, username: me?.username ?? '', link: me ? `https://t.me/${me.username}?start=${code}` : '' };
    },
    linked: (person) => Object.values(links()).filter((l) => l.id === person.id).map((l) => ({ tg: l.tg, at: l.at })),
    unlink(person) { const l = links(); for (const [c, v] of Object.entries(l)) if (v.id === person.id) delete l[c]; saveLinks(l); },
  };
}
