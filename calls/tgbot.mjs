// The receipts bot in Telegram. Only chats linked to a login of the kindergarten are served: the employee presses «Подключить»
// in the app, gets a one-time code (15 minutes) and sends it to the bot (or opens the bot by the link with it).
// A photo of a receipt from a linked chat is kept with the service (calls-data/receipts/<yyyy-mm>/<id>.jpg), read by Claude
// (receipts.mjs) and lands in the app as «ожидает подтверждения» (user 25.12: «rasm yuborsa shu rasm cheki tizimga tushadi va
// uni potverdit berish kerak»). The owner or anyone who may write expenses confirms it on «Расходы и касса» → then the cash
// expense and the warehouse receipts are written as the person who confirmed. The sender hears back in Telegram.
// Nothing goes to the AI but the photo and the names of the warehouse's products.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readReceipts, planReceipt, planText, receiptKey, money } from './receipts.mjs';

// photos sent together (a Telegram album, up to 10) are read together, as in the clinic's receipts bot (user 25.12: «bir vaqtda
// bir nechta chekni ham, bitta uzunini ham olib jo‘nata olsin, FMSdagi bot kabi»): one long receipt in parts → one receipt,
// several receipts on the photos → each its own, confirmed on its own
const CODE_MINUTES = 15, MAX_FILE = 15 * 1024 * 1024, MAX_TOTAL = 25 * 1024 * 1024, ALBUM_WAIT = 4000;
const HELP = 'Chek rasmini yuboring — sanasi, mahsulotlari va summasini o‘qib, dasturga tasdiqlash uchun yuboraman. Tasdiqlangach xarajatga va omborga yoziladi.\n\n'
  + '📷 Chek tekis turgan, to‘liq va aniq bo‘lsin: do‘kon nomi, mahsulotlar va jami summa ko‘rinsin.\n'
  + '📏 Chek uzun bo‘lsa — uzoqdan olmang (yozuv mayda bo‘lib o‘qilmaydi). Yuqoridan pastga 2–3 qismga bo‘lib suratga oling, qismlar bir-biriga ozgina kirib tursin, keyin rasmlarni galereyada birga belgilab BITTA xabarda yuboring — bitta chek qilib o‘qiyman.\n'
  + '🧾 Bir nechta chek bo‘lsa — stolga yonma-yon qo‘yib bitta rasmga oling yoki har birini suratga olib, hammasini bitta xabarda yuboring (10 tagacha) — har bir chek alohida tasdiqlanadi.\n\n'
  + '/chiqish — botdan uzilish';
const STRANGER = 'Bu bot NAMUNA BABY xodimlari uchun. Ulanish: dasturda «Чеки через Telegram» → «Подключить мой Telegram», keyin bu yerga kodni yuboring.';
const SITE = 'https://test.farhodlivestock.uz/';
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf' };
const tashkent = (ms = Date.now()) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

export function receiptBot({ store, app, log, spend, cost, api = process.env.TG_API || 'https://api.telegram.org' }) {
  let token = '', me = null, running = false, error = '', queue = Promise.resolve(), gen = 0;
  const codes = new Map(), tries = new Map(), { db } = store;
  db.exec(`CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY, at INTEGER NOT NULL, chat TEXT NOT NULL DEFAULT '', msg INTEGER NOT NULL DEFAULT 0, sender TEXT NOT NULL,
    photo TEXT NOT NULL, mime TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'wait', reading TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT '',
    dup TEXT NOT NULL DEFAULT '', decided_by TEXT NOT NULL DEFAULT '', decided_at INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', result TEXT NOT NULL DEFAULT '');
    CREATE INDEX IF NOT EXISTS receipts_status ON receipts (status, at);`);
  // photos: every picture of the receipt [{file, mime}] (a long one in parts); grp/part: the receipts found on the same photos
  const cols = db.prepare('PRAGMA table_info(receipts)').all().map((c) => c.name);
  for (const [c, def] of [['photos', "TEXT NOT NULL DEFAULT ''"], ['grp', "TEXT NOT NULL DEFAULT ''"], ['part', 'INTEGER NOT NULL DEFAULT 0']]) if (!cols.includes(c)) db.exec(`ALTER TABLE receipts ADD COLUMN ${c} ${def}`);
  const albums = new Map();
  const kvJson = (k, dflt) => { try { return JSON.parse(store.kv(k) || 'null') ?? dflt; } catch { return dflt; } };
  const links = () => kvJson('rcpt:links', {});
  const saveLinks = (l) => store.kv('rcpt:links', JSON.stringify(l));
  const row = (id) => { const r = db.prepare('SELECT * FROM receipts WHERE id=?').get(String(id ?? '')); return r ? { ...r, sender: JSON.parse(r.sender), photos: r.photos ? JSON.parse(r.photos) : [{ file: r.photo, mime: r.mime }], reading: r.reading ? JSON.parse(r.reading) : null, result: r.result ? JSON.parse(r.result) : null } : null; };
  const fail = (status, message) => Object.assign(new Error(message), { status });

  async function tg(method, body, timeoutMs = 30_000) {
    const r = await fetch(`${api}/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(timeoutMs) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw Object.assign(new Error(`Telegram ${method}: ${j.description ?? 'HTTP ' + r.status}`), { code: j.error_code ?? r.status });
    return j.result;
  }
  const say = (chat, text, extra = {}) => tg('sendMessage', { chat_id: chat, text, ...extra });
  const edit = (chat, id, text, extra = {}) => tg('editMessageText', { chat_id: chat, message_id: id, text, ...extra }).catch((e) => { if (!/not modified/.test(e.message)) throw e; });
  const quietly = (p) => p.catch((e) => log('receipts bot telegram:', String(e.message).slice(0, 200)));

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
    if (!who) return say(chat, STRANGER);
    if (/^\/(chiqish|stop)\b/i.test(words)) { const l = links(); delete l[chat]; saveLinks(l); return say(chat, 'Botdan uzildingiz. Qayta ulanish uchun dasturdan yangi kod oling.'); }
    const photo = m.photo?.length ? m.photo.at(-1) : null;
    const doc = m.document && EXT[m.document.mime_type] ? m.document : null;
    if (photo || doc) {
      const file = photo ? { id: photo.file_id, size: photo.file_size, mime: 'image/jpeg' } : { id: doc.file_id, size: doc.file_size, mime: doc.mime_type };
      if (!m.media_group_id) return receive(chat, who, [file], m.message_id);
      // an album comes as one message per photo: they wait for each other (4 s after the last) and are read together
      const key = chat + ':' + m.media_group_id, a = albums.get(key) ?? { files: [], first: m.message_id };
      a.files.push({ ...file, msg: m.message_id }); a.first = Math.min(a.first, m.message_id);
      clearTimeout(a.timer);
      a.timer = setTimeout(() => { albums.delete(key); queue = queue.then(() => receive(chat, who, a.files.sort((x, y) => x.msg - y.msg).slice(0, 10), a.first)).catch((e) => log('receipts bot:', String(e.message).slice(0, 300))); }, ALBUM_WAIT);
      albums.set(key, a);
      return;
    }
    if (m.document) return say(chat, 'Chekni rasm (jpg, png) yoki PDF qilib yuboring.');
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

  /**
   * Photos from a linked chat (one, or an album): kept, read together, and every receipt found waits in the app on its own;
   * the sender sees what was read — one message per receipt, each with its own «Bekor qilish».
   */
  async function receive(chat, who, files, replyTo) {
    if (files.some((f) => f.size && f.size > MAX_FILE)) return say(chat, 'Fayl juda katta (15 MB gacha).');
    const many = files.length > 1, reply = replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {};
    const wait = await say(chat, many ? `🔎 ${files.length} ta rasm qabul qilindi — birga o‘qiyapman…` : '🔎 Chekni o‘qiyapman…', reply);
    let ctx;
    try { ctx = await app.context(who); } catch (e) { return edit(chat, wait.message_id, e.status === 403 ? '❌ Dasturda sizga kirish berilmagan yoki o‘chirilgan.' : '❌ Dastur bilan aloqa yo‘q, keyinroq yuboring.'); }
    if (!ctx.rights.send) return edit(chat, wait.message_id, '❌ Sizda chek yuborish huquqi yo‘q (kassa, xarajat yoki ombor).');
    const grp = crypto.randomBytes(5).toString('hex'), folder = path.join(store.dir, 'receipts', tashkent().slice(0, 7)), photos = [];
    let total = 0;
    try {
      for (const [k, file] of files.entries()) {
        const f = await tg('getFile', { file_id: file.id });
        const r = await fetch(`${api}/file/bot${token}/${f.file_path}`, { signal: AbortSignal.timeout(60_000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const image = Buffer.from(await r.arrayBuffer());
        total += image.length;
        if (image.length > MAX_FILE || total > MAX_TOTAL) return edit(chat, wait.message_id, '❌ Fayllar juda katta (bittasi 15 MB, hammasi 25 MB gacha).');
        fs.mkdirSync(folder, { recursive: true });
        const file1 = path.join(folder, `${grp}${many ? '-' + (k + 1) : ''}.${EXT[file.mime] ?? 'jpg'}`);
        fs.writeFileSync(file1, image);
        photos.push({ file: file1, mime: file.mime });
      }
    } catch (e) { log('receipts bot file:', e.message); return edit(chat, wait.message_id, '❌ Rasmni Telegramdan olib bo‘lmadi, yana yuboring.'); }
    const sender = JSON.stringify({ id: who.id, email: who.email, name: who.name });
    const res = await readAll(photos, ctx);
    const add = (id, part, pics, msg, reading, error) => {
      db.prepare('INSERT INTO receipts (id, at, chat, msg, sender, photo, mime, photos, grp, part, reading, error, dup) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, Date.now(), chat, msg, sender, pics[0].file, pics[0].mime, JSON.stringify(pics), grp, part, reading ? JSON.stringify(reading) : '', error, reading ? dupOf(id, reading) : '');
      return row(id);
    };
    if (!res.receipts.length) {
      // nothing read: the photos still wait in the app, to be typed in by hand or read again
      const r = add(grp, 0, photos, wait.message_id, null, res.error);
      log('receipts bot: receipt', grp, 'from', who.name, 'not read:', res.error);
      await edit(chat, wait.message_id, `📥 Chek rasm${many ? 'lari' : 'i'} dasturga tushdi, lekin AI o‘qiy olmadi (${res.error}).\nDasturda qo‘lda kiritiladi yoki rasmni yana yuboring.`, { reply_markup: cancelButton(r.id) });
      return void tellConfirmers([r], chat);
    }
    const rows = [];
    if (res.receipts.length > 1) await edit(chat, wait.message_id, `📥 ${many ? files.length + ' ta rasmda' : 'Rasmda'} ${res.receipts.length} ta chek topildi — har biri alohida tasdiqlanadi.${res.problem ? '\n⚠️ ' + res.problem : ''}`);
    for (const [i, rc] of res.receipts.entries()) {
      const id = res.receipts.length === 1 ? grp : grp + '-' + (i + 1), pics = rc.pictures.map((n) => photos[n - 1]).filter(Boolean);
      const r = add(id, i, pics.length ? pics : photos, 0, rc, '');
      const plan = planReceipt(rc, ctx, { draftId: id, who: who.name });
      const body = (rc.where && res.receipts.length > 1 ? `📍 ${rc.where}\n` : '') + planText(plan, { duplicate: r.dup })
        + (twinOf(r) ? `\n⚠️ Bu chek ${twinOf(r)} da ham yuborilgan va tasdiq kutmoqda — bittasi tasdiqlanadi.` : '') + '\n\n⏳ Dasturda tasdiqlanishi kutilmoqda.';
      const msg = res.receipts.length === 1 ? (await edit(chat, wait.message_id, body, { reply_markup: cancelButton(id) }), wait.message_id) : (await quietly(say(chat, body, { reply_markup: cancelButton(id) })))?.message_id ?? 0;
      db.prepare('UPDATE receipts SET msg=? WHERE id=?').run(msg, id);
      rows.push({ ...r, plan });
    }
    log('receipts bot:', rows.length, 'receipt(s)', grp, 'from', who.name, 'on', files.length, 'photo(s)');
    void tellConfirmers(rows, chat);
  }
  const cancelButton = (id) => ({ inline_keyboard: [[{ text: '❌ Bekor qilish', callback_data: 'no:' + id }]] });

  /** The AI (Claude, else Gemini) reads the kept photos together: {receipts[], problem, error}. */
  async function readAll(photos, ctx) {
    const res = await readReceipts(store.keys(), photos.map((p) => ({ data: fs.readFileSync(p.file).toString('base64'), mime: p.mime })), ctx);
    if (res.model && (res.tin || res.tout)) spend(res.model, res.tin, res.tout, cost(res.model, res.tin, res.tout));
    if (!res.ok) return { receipts: [], problem: '', error: String(res.error || 'AI javob bermadi').slice(0, 300) };
    return { receipts: res.receipts, problem: res.problem, error: res.receipts.length ? '' : (res.problem ? 'rasmda chek o‘qilmadi: ' + res.problem : 'rasmda chek topilmadi').slice(0, 300) };
  }
  /** The same receipt already confirmed (when), so it is not written twice. */
  const dupOf = (id, rc) => { const b = db.prepare("SELECT decided_at FROM receipts WHERE id<>? AND status='done' AND result<>'' AND json_extract(result,'$.key')=?").get(id, receiptKey(rc)); return b ? tashkent(b.decided_at) : ''; };
  /** The same receipt sent twice while still waiting: the later one says when the first came. */
  function twinOf(r) {
    const key = r.status === 'wait' && r.reading ? receiptKey(r.reading) : '';
    const t = key ? db.prepare("SELECT at, reading FROM receipts WHERE id<>? AND status='wait' AND (at<? OR (at=? AND id<?)) AND reading<>''").all(r.id, r.at, r.at, r.id).find((x) => receiptKey(JSON.parse(x.reading)) === key) : null;
    return t ? tashkent(t.at) : '';
  }
  /** «Qayta o‘qish»: its photos read again; of several receipts on them, the one in its place among the receipts of those photos. */
  async function read(id, ctx) {
    const r = row(id), res = await readAll(r.photos, ctx);
    if (!res.receipts.length) { db.prepare('UPDATE receipts SET error=? WHERE id=?').run(res.error, id); return; }
    const mates = r.grp ? db.prepare('SELECT id, reading FROM receipts WHERE grp=? ORDER BY part').all(r.grp) : [];
    const where = r.reading?.where, i = mates.findIndex((m) => m.id === id);
    const rc = (where && res.receipts.find((x) => x.where === where)) || (mates.length > 1 && res.receipts.length >= mates.length ? res.receipts[i] : null) || res.receipts[0];
    db.prepare("UPDATE receipts SET reading=?, error='', dup=? WHERE id=?").run(JSON.stringify(rc), dupOf(id, rc), id);
  }

  /** The owner and those who may write expenses hear of a new receipt in their own linked chats. */
  async function tellConfirmers(rows, fromChat) {
    const r = rows[0], what = rows.length > 1 ? `${rows.length} ta yangi chek tasdiq kutmoqda: ${r.sender.name}, jami ${money(rows.reduce((v, x) => v + (x.plan?.total ?? 0), 0))} so‘m`
      : `Yangi chek tasdiq kutmoqda: ${r.sender.name}${r.plan ? `, ${r.plan.shop}, ${money(r.plan.total)} so‘m` : ' (AI o‘qiy olmadi)'}`;
    for (const [chat, person] of Object.entries(links())) {
      if (chat === fromChat) continue;
      const ctx = await app.context(person).catch(() => null);
      if (!ctx?.rights?.expenses) continue;
      await quietly(say(chat, `🧾 ${what}.\nTasdiqlash: ${SITE} → «Xarajatlar va kassa» («Расходы и касса») → «Cheklar Telegram orqali».`));
    }
  }

  async function answer(q) {
    const [what, id] = String(q.data ?? '').split(':'), chat = String(q.message?.chat?.id ?? '');
    const done = (text) => tg('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text } : {}) }).catch(() => {});
    const r = row(id);
    if (what !== 'no' || !r || r.chat !== chat) return done('Bu xabar eskirgan');
    if (r.status !== 'wait') return done(r.status === 'done' ? 'Chek allaqachon tasdiqlangan' : 'Chek allaqachon yopilgan');
    db.prepare("UPDATE receipts SET status='cancel', decided_at=?, decided_by=? WHERE id=? AND status='wait'").run(Date.now(), r.sender.name, id);
    await done('Bekor qilindi');
    return edit(chat, q.message.message_id, '❌ Bekor qilindi: chek dasturdan olib tashlandi.');
  }

  // ───── for the app (calls server endpoints): the list, the photo, confirm / reject / read again ─────
  function view(r, ctx) {
    const plan = r.reading ? planReceipt(r.reading, ctx, { draftId: r.id, who: r.sender.name }) : null;
    const twin = twinOf(r);
    return { id: r.id, at: tashkent(r.at), sender: r.sender.name, status: r.status, error: r.error, dup: r.dup, twin, photos: r.photos.length, where: r.reading?.where ?? '', decidedBy: r.decided_by, decidedAt: r.decided_at ? tashkent(r.decided_at) : '', note: r.note,
      reading: r.reading ? { date: r.reading.date, shop: r.reading.shop, total: r.reading.total, category: r.reading.category } : null,
      plan: r.status === 'done' && r.result ? r.result.plan : plan && { date: plan.date, total: plan.total, category: plan.category, shop: plan.shop, stock: plan.stock, onlyExpense: plan.onlyExpense, newOnes: plan.newOnes, warnings: plan.warnings, canNew: plan.canNew } };
  }
  async function notify(r, text) { if (r.chat) await quietly(r.msg ? edit(r.chat, r.msg, text) : say(r.chat, text)); }

  return {
    /** Starts with a token (checked by getMe); '' stops. Returns the bot's @name or throws. */
    async start(next) {
      running = false; error = ''; me = null; token = String(next ?? '').trim(); const mine = ++gen;
      if (!token) return '';
      me = await tg('getMe');
      if (mine !== gen) return me.username;
      running = true; void poll(mine);
      log('receipts bot on as @' + me.username);
      return me.username;
    },
    stop() { running = false; gen++; },
    appContext: (person) => app.context(person),
    info: () => ({ on: running, username: me?.username ?? '', error }),
    waiting: () => db.prepare("SELECT count(*) AS n FROM receipts WHERE status='wait'").get().n,
    /** A one-time code for a signed-in employee to send to the bot. */
    linkCode(person, name) {
      for (const [c, v] of codes) if (v.person.id === person.id || v.until < Date.now()) codes.delete(c);
      let code;
      do code = String(crypto.randomInt(100000, 1000000)); while (codes.has(code));
      codes.set(code, { person: { id: person.id, email: person.email }, name, until: Date.now() + CODE_MINUTES * 60e3 });
      return { code, minutes: CODE_MINUTES, username: me?.username ?? '', link: me ? `https://t.me/${me.username}?start=${code}` : '' };
    },
    linked: (person) => Object.values(links()).filter((l) => l.id === person.id).map((l) => ({ tg: l.tg, at: l.at })),
    unlink(person) { const l = links(); for (const [c, v] of Object.entries(l)) if (v.id === person.id) delete l[c]; saveLinks(l); },
    /** The receipts for the confirming person: waiting ones (all = also the decided ones of the last 60 days). */
    list(ctx, all) {
      const rows = db.prepare(`SELECT id FROM receipts WHERE ${all ? "status<>'wait' AND at>?" : "status='wait' AND at>?"} ORDER BY at DESC LIMIT 200`).all(all ? Date.now() - 60 * 86400e3 : 0);
      return rows.map(({ id }) => view(row(id), ctx));
    },
    photo(id, n = 0) { const r = row(id), p = r?.photos[Number(n) || 0]; return p && fs.existsSync(p.file) ? p : null; },
    async reread(id, ctx) {
      const r = row(id);
      if (!r || r.status !== 'wait') throw fail(404, 'Чек не найден или уже обработан');
      await read(id, ctx);
      return view(row(id), ctx);
    },
    /** Confirms a waiting receipt with the confirming person's corrections; written as that person. */
    async confirm(id, person, ctx, { date, category, total, withNew, manual }) {
      const r = row(id);
      if (!r || r.status !== 'wait') throw fail(404, 'Чек не найден или уже обработан');
      if (!r.reading && !manual) throw fail(400, 'Чек не прочитан: введите его вручную, прочитайте ещё раз или отклоните');
      // typed by hand (a faded receipt, or the AI's lines corrected): the lines name the product by id, the amount in its unit
      const base = manual ? { fiscal: '', ...(r.reading ?? {}), isReceipt: true, shop: manual.shop || r.reading?.shop || '', items: manual.lines.map((l) => ({ name: l.name, sum: l.sum, count: 1, packAmount: 0, packUnit: '', product: '', stockable: !!l.productId, newName: '', newUnit: 'шт', store: 'food', ...(l.productId ? { productId: l.productId, qty: l.qty, ...(l.entered ? { entered: l.entered } : {}) } : {}) })) } : r.reading;
      const rc = { ...base, ...(date ? { date } : {}), ...(category ? { category } : {}), ...(Number.isSafeInteger(total) && total > 0 ? { total } : {}) };
      const plan = planReceipt(rc, ctx, { draftId: r.id, who: r.sender.name, withNew: !!withNew && !manual });
      if (!(plan.total > 0)) throw fail(400, 'Укажите сумму расхода');
      const res = await app.apply(person, plan.actions);
      if (!res.ok) throw fail(400, res.error || 'Не удалось записать');
      const result = { key: receiptKey(rc), plan: { date: plan.date, total: plan.total, category: plan.category, shop: plan.shop, stock: plan.stock, onlyExpense: plan.onlyExpense, newOnes: plan.newOnes, warnings: [], canNew: false } };
      db.prepare("UPDATE receipts SET status='done', decided_by=?, decided_at=?, result=? WHERE id=?").run(ctx.name || '', Date.now(), JSON.stringify(result), id);
      log('receipts bot: receipt', id, 'confirmed by', ctx.name, plan.total, 'sum,', plan.stock.length, 'stock lines');
      await notify(r, planText(plan, { done: true }) + `\n\nTasdiqladi: ${ctx.name}`);
      return view(row(id), ctx);
    },
    async reject(id, ctx, reason) {
      const r = row(id);
      if (!r || r.status !== 'wait') throw fail(404, 'Чек не найден или уже обработан');
      const note = String(reason ?? '').trim().slice(0, 300);
      db.prepare("UPDATE receipts SET status='rejected', decided_by=?, decided_at=?, note=? WHERE id=?").run(ctx.name || '', Date.now(), note, id);
      await notify(r, `❌ Chek rad etildi (${ctx.name})${note ? ': ' + note : ''}.\nXarajat va omborga yozilmadi.`);
      return view(row(id), ctx);
    },
  };
}
