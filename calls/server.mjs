// Namuna Baby — «Аудио-аналитика»: the calls of the kindergarten's telephone station, their recordings, what Gemini heard and
// how Claude graded it, and the link to the CRM. Listens on 127.0.0.1 only; the front proxy sends /api/calls/* here with the
// signed-in user's headers, and this service asks the app what that user may see.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openStore, localStamp, dayStart, phoneOf } from './store.mjs';
import { advise, speak, namesIn, codesIn, ADVISE_MODEL, SPEAK_MODEL } from './advisor.mjs';
import { pbxOf, onlinePbx, clicalls, moizvonki, mzHost, ours, PBX_KINDS } from './pbx.mjs';
import { gemHear, gemCheck, claudeJson, claudeCheck, graderSystem, parseReview, tokensCost, waitable, MIME, GRADE_MODELS, CRITERIA, TYPES, RESULTS, OBJECTIONS, SOURCES, TOPICS } from './ai.mjs';
import { callStats } from './stats.mjs';
import { receiptBot } from './tgbot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.NAMUNA_CALLS_PORT || 8793);
const APP = `http://127.0.0.1:${Number(process.env.NAMUNA_APP_PORT || 8790)}`;
const store = openStore(process.env.NAMUNA_CALLS_DATA || path.join(here, '..', 'calls-data'));
const { db } = store;
const SECRET = store.secret();
const log = (...a) => console.log(new Date().toISOString(), ...a);
const today = () => localStamp(Date.now() / 1000).slice(0, 10);

// ───── the app: who is asking, and the CRM's side of a call ─────
const seen = new Map();
async function access(req) {
  const id = String(req.headers['oai-authenticated-user-id'] || ''), email = String(req.headers['oai-authenticated-user-email'] || '');
  if (!id || !email) return null;
  const k = id + '|' + email, hit = seen.get(k);
  if (hit && Date.now() - hit.at < 15_000) return hit.v;
  try {
    const r = await fetch(APP + '/api/calls-access', { headers: { 'oai-authenticated-user-id': id, 'oai-authenticated-user-email': email }, signal: AbortSignal.timeout(15_000) });
    const v = r.ok ? await r.json() : null;
    seen.set(k, { at: Date.now(), v });
    if (seen.size > 500) seen.clear();
    return v;
  } catch { return null; }
}
async function hook(method, body) {
  const r = await fetch(APP + '/api/calls-hook', { method, headers: { 'x-namuna-calls': SECRET, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error('приложение: HTTP ' + r.status);
  return r.json();
}
// ───── the receipts bot (tgbot.mjs): what the person may write, and writing the confirmed receipt as that person ─────
/** Lines typed by hand on the app's receipt card: product id + amount in the product's unit (+ how typed), or a name only. */
function manualOf(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.lines) || m.lines.length > 60) return undefined;
  const lines = m.lines.map((l) => ({ name: String(l?.name ?? '').trim().slice(0, 120), sum: Math.round(Number(l?.sum)), productId: typeof l?.productId === 'string' ? l.productId.slice(0, 100) : '', qty: Number(l?.qty),
    entered: l?.entered && ['pack', 'small'].includes(l.entered.key) && Number(l.entered.qty) > 0 && Number(l.entered.factor) > 0 ? { qty: Number(l.entered.qty), key: l.entered.key, factor: Number(l.entered.factor) } : undefined }))
    .filter((l) => Number.isSafeInteger(l.sum) && l.sum >= 0 && (l.productId ? l.qty > 0 && Number.isFinite(l.qty) : l.name));
  return { shop: String(m.shop ?? '').trim().slice(0, 80), lines };
}
const asPerson = (person) => ({ 'x-namuna-calls': SECRET, 'x-namuna-person-id': person.id, 'x-namuna-person-email': person.email });
const bot = receiptBot({ store, log, spend: (...x) => store.spend(...x), cost: tokensCost, app: {
  async context(person) {
    const r = await fetch(APP + '/api/calls-hook?receipt=1', { headers: asPerson(person), signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw Object.assign(new Error('приложение: HTTP ' + r.status), { status: r.status });
    return r.json();
  },
  async apply(person, actions) {
    const r = await fetch(APP + '/api/calls-hook', { method: 'POST', headers: { ...asPerson(person), 'Content-Type': 'application/json' }, body: JSON.stringify({ receipt: { person, actions } }), signal: AbortSignal.timeout(30_000) });
    const j = await r.json().catch(() => ({}));
    return r.ok && j.ok ? { ok: true } : { ok: false, error: j.error || 'HTTP ' + r.status };
  },
} });

let refAt = 0, ref = { name: 'NAMUNA BABY', text: '' };
async function reference() {
  if (Date.now() - refAt < 600_000) return ref;
  try { const j = await hook('GET'); ref = { name: j.name || 'NAMUNA BABY', text: j.text || '' }; refAt = Date.now(); } catch {}
  return ref;
}

// ───── the background work: take the calls, tell the CRM, hear and grade ─────
const state = { syncAt: 0, syncTried: 0, syncError: '', pausedUntil: 0, pauseWhy: '', busy: false };
let station = { of: '', pbx: null }; // one signed-in station object while its settings stay the same
function addCall(c, minSec) {
  const ai = c.status === 'answered' && c.talk >= minSec ? 'wait' : '';
  const added = db.prepare('INSERT OR IGNORE INTO calls (id,src,dir,started,stamp,phone,ext,who,wait,talk,status,rec,ai,rec_url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(c.id, c.src, c.dir, c.started, localStamp(c.started), c.phone, c.ext ?? '', c.who ?? '', c.wait ?? 0, c.talk ?? 0, c.status, c.rec ?? '', ai, c.recUrl ?? '').changes > 0;
  // a telephone may upload the recording after the call itself
  if (!added && c.recUrl) db.prepare("UPDATE calls SET rec_url=? WHERE id=? AND rec_url=''").run(c.recUrl, c.id);
  return added;
}
let mzUsers = []; // the users of the «Мои звонки» account, for the settings page and the dialling
/** Recordings the station gave a link to are kept here at once (the station keeps them a short time only). */
async function fetchRecordings() {
  const pbx = station.pbx;
  if (!pbx) return;
  for (const c of db.prepare("SELECT * FROM calls WHERE rec='' AND rec_url<>'' AND rec_try<20 ORDER BY rec_try, started DESC LIMIT 6").all()) {
    try {
      const audio = await pbx.recording(c);
      if (!audio || audio.length < 500) throw new Error('пустая запись');
      const ext = audio.subarray(0, 4).toString('latin1') === 'RIFF' ? 'wav' : audio.subarray(4, 8).toString('latin1') === 'ftyp' ? 'm4a' : audio.subarray(0, 4).toString('latin1') === 'OggS' ? 'ogg' : 'mp3';
      const file = store.recFile(c.id, c.started, ext); fs.writeFileSync(file, audio);
      db.prepare('UPDATE calls SET rec=? WHERE id=?').run(file, c.id);
    } catch (e) { db.prepare('UPDATE calls SET rec_try=rec_try+1 WHERE id=?').run(c.id); if (c.rec_try >= 19) log('recording not taken', c.id, String(e.message).slice(0, 120)); }
  }
}
async function sync() {
  const s = store.settings(), sig = JSON.stringify(s.pbx);
  if (station.of !== sig) station = { of: sig, pbx: pbxOf(s) };
  const pbx = station.pbx;
  if (!pbx || Date.now() - state.syncTried < (pbx.every ?? 20) * 1000) return;
  state.syncTried = Date.now();
  const now = Math.floor(Date.now() / 1000);
  let from = Number(store.kv('cursor')) || Math.max(dayStart(s.fromDate || today()), now - 3 * 86400);
  try {
    // a day at a time: the station answers a long period slowly
    for (; from < now; from += 86400) {
      const to = Math.min(now, from + 86400);
      let added = 0;
      for (const c of await pbx.history(from - (pbx.lag ?? 180), to)) if (ours(s, c) && c.started >= dayStart(s.fromDate || '2000-01-01') && addCall({ ...c, who: s.ext[c.ext] ?? '' }, s.minSec)) added++;
      if (added) log('sync: new calls', added);
      store.kv('cursor', to - 60);
    }
    state.syncAt = Date.now(); state.syncError = '';
    if (pbx.users) mzUsers = await pbx.users().catch(() => mzUsers);
  } catch (e) { state.syncError = String(e.message).slice(0, 200); }
}
async function link() {
  const s = store.settings();
  const rows = db.prepare('SELECT * FROM calls WHERE crm=0 ORDER BY started LIMIT 25').all();
  if (!rows.length) return;
  const events = rows.map((c) => ({ kind: 'call', call: { id: c.id, at: c.stamp, dir: c.dir, phone: c.phone, talk: c.talk, status: c.status === 'answered' ? 'answered' : 'missed', who: c.who || s.ext[c.ext] || s.owner } }));
  const { results } = await hook('POST', { events, actions: s.actions });
  rows.forEach((c, i) => { const r = results?.[i] ?? {}; db.prepare('UPDATE calls SET crm=1, lead=?, child=?, known=? WHERE id=?').run(r.lead ?? '', r.child ?? '', r.created ? 'new' : r.lead ? 'lead' : r.child ? 'child' : '', c.id); });
}
async function pushReviews() {
  const s = store.settings();
  const rows = db.prepare("SELECT id, review FROM calls WHERE ai='done' AND crm=1 AND crm2=0 LIMIT 25").all();
  if (!rows.length) return;
  const events = rows.map((c) => { const r = JSON.parse(c.review); return { kind: 'review', call: { id: c.id }, review: { summary: r.summary, score: r.score, parent: r.facts.parent, child: r.facts.child, age: r.facts.age, visit: r.visit, followup: r.followup } }; });
  await hook('POST', { events, actions: s.actions });
  for (const c of rows) db.prepare('UPDATE calls SET crm2=1 WHERE id=?').run(c.id);
}
const fail = (c, why, final = false) => { const tries = c.tries + 1, stop = final || tries >= 3; db.prepare('UPDATE calls SET tries=?, ai=?, ai_error=?, ai_at=? WHERE id=?').run(tries, stop ? 'error' : 'wait', String(why).slice(0, 300), Math.floor(Date.now() / 1000) + 300 * tries, c.id); };
async function analyseOne(c, s, keys) {
  let file = c.rec && fs.existsSync(c.rec) ? c.rec : '';
  if (!file) {
    const pbx = c.src === 'pbx' ? station.pbx ?? pbxOf(s, true) : null, audio = pbx ? await pbx.recording(c).catch(() => null) : null;
    if (!audio) return fail(c, 'запись разговора не найдена');
    file = store.recFile(c.id, c.started); fs.writeFileSync(file, audio);
    db.prepare('UPDATE calls SET rec=? WHERE id=?').run(file, c.id);
  }
  const garden = (await reference()).name;
  const heard = await gemHear(keys.gemini, s.hearModel, fs.readFileSync(file), MIME[path.extname(file).slice(1).toLowerCase()] ?? 'audio/mpeg', s.lang, garden);
  if (!heard.ok) { if (waitable(heard)) return pause(heard.error); return fail(c, heard.error); }
  let cost = tokensCost(s.hearModel, heard.tin, heard.tout);
  store.spend(s.hearModel, heard.tin, heard.tout, cost);
  db.prepare('UPDATE calls SET transcript=?, voice=?, cost=? WHERE id=?').run(heard.text, heard.voice, cost, c.id);
  if ((heard.text.match(/\p{L}/gu) ?? []).length < 20) return db.prepare("UPDATE calls SET ai='skip', summary='Разговора почти нет', ai_at=? WHERE id=?").run(Math.floor(Date.now() / 1000), c.id);
  const week = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'][new Date(c.stamp.slice(0, 10) + 'T00:00:00Z').getUTCDay()];
  const user = `Дата и время звонка: ${c.stamp.replace('T', ' ')} (${week}). ${c.dir === 'in' ? 'Входящий звонок (позвонили в сад).' : 'Исходящий звонок (сотрудник сада позвонил сам).'}\n\nРасшифровка:\n${heard.text}${heard.voice ? '\n\nКак звучал разговор:\n' + heard.voice : ''}`;
  const g = await claudeJson(keys.claude, s.gradeModel, graderSystem(s.lang, await reference()), user);
  if (!g.ok) { if (waitable(g)) return pause(g.error); return fail(c, g.error, g.status === 200 && /отказался/.test(g.error)); }
  const gc = tokensCost(s.gradeModel, g.tin, g.tout); cost += gc;
  store.spend(s.gradeModel, g.tin, g.tout, gc);
  const r = parseReview(g.json);
  db.prepare("UPDATE calls SET ai='done', ai_error='', ai_at=?, review=?, summary=?, score=?, type=?, result=?, complaint=?, cost=?, wrong=0, crm2=0 WHERE id=?")
    .run(Math.floor(Date.now() / 1000), JSON.stringify(r), r.summary, r.score, r.type, r.result, r.complaint?.level ?? '', cost, c.id);
  log('analysed', c.id, 'score', r.score, 'type', r.type);
}
function pause(why) { state.pausedUntil = Date.now() + 600_000; state.pauseWhy = why; log('paused 10 min:', why); }
async function analyse() {
  const s = store.settings(), keys = store.keys();
  if (!s.enabled || !keys.gemini || !keys.claude) return;
  for (let n = 0; n < 4 && Date.now() >= state.pausedUntil; n++) {
    const done = db.prepare("SELECT count(*) AS n FROM calls WHERE ai IN ('done','skip') AND ai_at>=?").get(dayStart(today())).n;
    if (done >= s.maxPerDay) return;
    const c = db.prepare("SELECT * FROM calls WHERE ai='wait' AND ai_at<=? ORDER BY started DESC LIMIT 1").get(Math.floor(Date.now() / 1000));
    if (!c) return;
    await analyseOne(c, s, keys);
  }
}
async function tick() {
  if (state.busy) return;
  state.busy = true;
  try {
    for (const [name, step] of [['sync', sync], ['link', link], ['recordings', () => !state.syncError && fetchRecordings()], ['analyse', analyse], ['link', link], ['reviews', pushReviews]]) {
      try { await step(); } catch (e) { log(name, 'failed:', String(e.message).slice(0, 200)); }
    }
  } finally { state.busy = false; }
}

// ───── the answers to the pages ─────
const LIST = `id, src, dir, started, stamp, phone, ext, who, wait, talk, status, (rec<>'') AS rec, lead, child, known, ai, ai_error, score, type, result, complaint, summary, wrong, listened,
  (SELECT min(b.started) FROM calls b WHERE b.phone=calls.phone AND calls.phone<>'' AND b.started>calls.started AND b.status='answered') AS back_at`;
function period(q) {
  const ok = (d) => /^\d{4}-\d\d-\d\d$/.test(d ?? '');
  const to = ok(q.get('to')) ? q.get('to') : today(), from = ok(q.get('from')) ? q.get('from') : to.slice(0, 8) + '01';
  return [dayStart(from), dayStart(to) + 86400];
}
function listCalls(q, only) {
  const where = [], args = [];
  if (q.get('lead')) { where.push('lead=?'); args.push(q.get('lead')); } else { const [a, b] = period(q); where.push('started>=? AND started<?'); args.push(a, b); }
  if (only) { where.push(`lead IN (${only.map(() => '?').join(',') || "''"})`); args.push(...only); }
  if (['in', 'out'].includes(q.get('dir'))) { where.push('dir=?'); args.push(q.get('dir')); }
  const st = q.get('status');
  if (['answered', 'missed', 'noanswer'].includes(st)) { where.push('status=?'); args.push(st); }
  if (st === 'open') where.push("status='missed' AND NOT EXISTS (SELECT 1 FROM calls b WHERE b.phone=calls.phone AND calls.phone<>'' AND b.started>calls.started AND b.status='answered')");
  if (q.get('complaint')) where.push("complaint<>'' AND wrong=0");
  if (q.get('type')) { where.push('type=?'); args.push(q.get('type')); }
  if (q.get('who')) { where.push('(who=? OR ext=?)'); args.push(q.get('who'), q.get('who')); }
  const digits = (q.get('q') ?? '').replace(/\D/g, '');
  if (digits.length >= 3) { where.push('phone LIKE ?'); args.push('%' + digits + '%'); }
  const limit = Math.min(500, Math.max(1, Number(q.get('limit')) || 200)), offset = Math.max(0, Number(q.get('offset')) || 0);
  const sql = ` FROM calls WHERE ${where.join(' AND ')}`;
  return { total: db.prepare('SELECT count(*) AS n' + sql).get(...args).n, rows: db.prepare(`SELECT ${LIST}${sql} ORDER BY started DESC LIMIT ${limit} OFFSET ${offset}`).all(...args) };
}
// The web phone: an employee talks from the browser through his own extension of the station (onlinePBX WebRTC).
// The extension is the one written for him in «Внутренние номера» (by his login or his name).
let factsText = '', factsNames = {}, factsIds = {}, factsAt = 0; // the kindergarten's numbers for the AI adviser, refreshed once a minute
let phoneSt = { k: '', st: null };
const online = new Map(); // login -> { name, ext, state, at }: who has the web phone on right now
function phoneStation(s) {
  const src = s.pbx.kind === 'onlinepbx' && s.pbx.key ? s.pbx : s.phone?.domain && s.phone?.key ? s.phone : null;
  if (!src) return null;
  const k = src.domain + '|' + src.key;
  if (phoneSt.k !== k) phoneSt = { k, st: onlinePbx({ domain: src.domain, key: src.key }) };
  return phoneSt.st;
}
function extOf(ext, login, name, ...ids) {
  const mine = [login, name, ...ids].map((x) => String(x ?? '').trim().toLowerCase()).filter(Boolean);
  return Object.keys(ext ?? {}).find((k) => mine.includes(String(ext[k]).trim().toLowerCase())) ?? '';
}
async function phoneLogin(a, login) {
  const s = store.settings();
  if (!s.phone?.on) return { off: 'Веб-телефон выключен' };
  const st = phoneStation(s);
  if (!st) return { off: 'Веб-телефон не подключён: нужны домен и ключ onlinePBX' };
  const ext = extOf(s.ext, login, a.name, a.staffId, a.admin ? s.owner : '');
  if (!ext) return { off: 'Вам не назначен внутренний номер' };
  try {
    const w = await st.webrtc(ext);
    if (!w) return { off: 'АТС не выдала доступ веб-телефона для номера ' + ext };
    const host = String(w.host).replace(/^wss?:\/\//, '');
    return { ws: 'wss://' + host, login: w.user + '@' + host.split(':')[0], password: w.password, ext, name: a.name || login };
  } catch (e) { return { off: e.message }; }
}
function whoOnline() {
  const now = Date.now();
  for (const [k, v] of online) if (now - v.at > 70_000) online.delete(k);
  return [...online.values()].map(({ name, ext, state }) => ({ name, ext, state }));
}

function publicSettings() {
  const s = store.settings(), k = store.keys(), t = today();
  const sum = (from) => db.prepare('SELECT coalesce(sum(n),0) AS n, coalesce(sum(cost),0) AS cost FROM spend WHERE day>=? AND model LIKE ?').get(from, 'claude-%');
  const all = (from) => db.prepare('SELECT coalesce(sum(cost),0) AS cost FROM spend WHERE day>=?').get(from).cost;
  return {
    pbx: { kind: s.pbx.kind, domain: s.pbx.domain, keySet: !!s.pbx.key, login: s.pbx.login, passSet: !!s.pbx.password, only: s.pbx.only, on: s.pbx.on !== false },
    mzUsers: s.pbx.kind === 'moizvonki' ? mzUsers.map(({ code, name, email, active }) => ({ code, name, email, active })) : [],
    recs: db.prepare("SELECT count(*) AS n, coalesce(sum(rec<>''),0) AS kept FROM calls WHERE status='answered' AND (rec<>'' OR rec_url<>'')").get(), enabled: s.enabled, actions: s.actions, minSec: s.minSec, maxPerDay: s.maxPerDay, fromDate: s.fromDate,
    phone: { on: !!s.phone?.on, domain: s.phone?.domain ?? '', keySet: !!s.phone?.key }, hearModel: s.hearModel, gradeModel: s.gradeModel, lang: s.lang, ext: s.ext, owner: s.owner, keys: { gemini: !!k.gemini, claude: !!k.claude },
    kinds: PBX_KINDS, gradeModels: GRADE_MODELS,
    status: { syncAt: state.syncAt, syncError: state.syncError, paused: Date.now() < state.pausedUntil ? state.pauseWhy : '',
      queue: db.prepare("SELECT count(*) AS n FROM calls WHERE ai='wait'").get().n, errors: db.prepare("SELECT count(*) AS n FROM calls WHERE ai='error'").get().n,
      today: { n: sum(t).n, cost: all(t) }, month: { n: sum(t.slice(0, 8) + '01').n, cost: all(t.slice(0, 8) + '01') } },
  };
}
async function saveSettings(b) {
  const s = store.settings(), err = (m) => { throw Object.assign(new Error(m), { status: 400 }); };
  if (b.pbx) {
    const kind = Object.hasOwn(PBX_KINDS, b.pbx.kind) ? b.pbx.kind : err('Выберите АТС');
    const domain = String(b.pbx.domain ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''), key = String(b.pbx.key ?? '').trim() || (domain === s.pbx.domain ? s.pbx.key : '');
    if (kind === 'onlinepbx') {
      if (!/^[a-z0-9.-]{4,80}$/.test(domain) || !key) err('Укажите домен АТС и ключ API');
      const bad = await onlinePbx({ domain, key }).check();
      if (bad) err(bad);
      if (!s.fromDate) s.fromDate = today();
    }
    const login = String(b.pbx.login ?? '').trim().slice(0, 120), password = String(b.pbx.password ?? '') || (login === s.pbx.login ? s.pbx.password : '');
    if (kind === 'clicalls') {
      if (!login || !password) err('Укажите логин и пароль Clicalls');
      const bad = await clicalls({ login, password }).check();
      if (bad) err(bad);
      if (!s.fromDate) s.fromDate = today();
    }
    let mz = null;
    if (kind === 'moizvonki') {
      const host = mzHost(b.pbx.domain), email = String(b.pbx.login ?? '').trim().toLowerCase().slice(0, 120), k = String(b.pbx.key ?? '').trim() || (host === s.pbx.domain && s.pbx.kind === 'moizvonki' ? s.pbx.key : '');
      if (!host) err('Укажите адрес кабинета «Мои звонки», например namuna.moizvonki.ru');
      if (!/^\S+@\S+\.\S+$/.test(email) || !k) err('Укажите e-mail администратора «Мои звонки» и ключ API (Настройки → Интеграция)');
      const st = moizvonki({ domain: host, login: email, key: k }), bad = await st.check();
      if (bad) err(bad);
      mzUsers = await st.users().catch(() => []);
      mz = { domain: host, login: email, key: k };
      if (!s.fromDate) s.fromDate = today();
    }
    const only = Array.isArray(b.pbx.only) ? [...new Set(b.pbx.only.map(String).filter((x) => /^\d{2,6}$/.test(x)))].slice(0, 50) : s.pbx.only ?? [];
    const next = mz ? { domain: mz.domain, login: mz.login } : { domain: kind === 'clicalls' ? '' : domain, login: kind === 'clicalls' ? login : '' };
    if (kind !== s.pbx.kind || next.domain !== s.pbx.domain || next.login !== s.pbx.login) store.kv('cursor', '');
    const on = typeof b.pbx.on === 'boolean' ? b.pbx.on : s.pbx.on !== false;
    s.pbx = kind === 'none' ? { kind, domain: '', key: '', login: '', password: '', only: [], on: true } : kind === 'clicalls' ? { kind, domain: '', key: '', login, password, only, on }
      : mz ? { kind, ...mz, password: '', only: [], on } : { kind, domain, key, login: '', password: '', only, on };
    state.syncTried = 0;
  }
  if (b.phone && typeof b.phone === 'object') {
    const old = s.phone ?? { on: false, domain: '', key: '' };
    const domain = String(b.phone.domain ?? old.domain).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''), key = String(b.phone.key ?? '').trim() || (domain === old.domain ? old.key : '');
    const on = typeof b.phone.on === 'boolean' ? b.phone.on : old.on;
    if (domain || key) {
      if (!/^[a-z0-9.-]{4,80}$/.test(domain) || !key) err('Веб-телефон: укажите домен onlinePBX и ключ API');
      if (domain !== old.domain || key !== old.key) { const bad = await onlinePbx({ domain, key }).check(); if (bad) err(bad); }
    }
    if (on && !(s.pbx.kind === 'onlinepbx' && s.pbx.key) && !(domain && key)) err('Веб-телефон работает через onlinePBX: укажите домен и ключ API');
    s.phone = { on, domain, key };
  }
  for (const f of ['enabled', 'actions']) if (typeof b[f] === 'boolean') s[f] = b[f];
  if (b.minSec !== undefined) s.minSec = Number.isInteger(b.minSec) && b.minSec >= 5 && b.minSec <= 600 ? b.minSec : err('Минимальная длина разговора: от 5 до 600 секунд');
  if (b.maxPerDay !== undefined) s.maxPerDay = Number.isInteger(b.maxPerDay) && b.maxPerDay >= 0 && b.maxPerDay <= 5000 ? b.maxPerDay : err('Лимит в день: от 0 до 5000');
  if (b.fromDate !== undefined) { if (!/^\d{4}-\d\d-\d\d$/.test(b.fromDate) || b.fromDate > today()) err('Проверьте дату'); if (b.fromDate !== s.fromDate) store.kv('cursor', ''); s.fromDate = b.fromDate; }
  if (b.lang !== undefined) s.lang = b.lang === 'ru' ? 'ru' : 'uz';
  if (b.gradeModel !== undefined) s.gradeModel = GRADE_MODELS.includes(b.gradeModel) ? b.gradeModel : err('Выберите модель оценки');
  if (b.hearModel !== undefined) s.hearModel = /^gemini-[\d.]+-flash$/.test(b.hearModel) ? b.hearModel : err('Выберите модель распознавания');
  if (b.owner !== undefined) s.owner = String(b.owner).slice(0, 100) || '@owner';
  if (b.ext !== undefined) {
    if (!b.ext || typeof b.ext !== 'object' || Object.keys(b.ext).length > 50) err('Проверьте внутренние номера');
    // «m2» — a user of the «Мои звонки» account
    s.ext = Object.fromEntries(Object.entries(b.ext).filter(([k, v]) => /^(\d{2,6}|m\d{1,9})$/.test(k) && typeof v === 'string' && v).map(([k, v]) => [k, v.slice(0, 100)]));
  }
  const keys = {};
  if (typeof b.geminiKey === 'string' && b.geminiKey.trim()) { const k = b.geminiKey.trim(), c = await gemCheck(k); if (!c.ok) err(c.error); keys.gemini = k; }
  if (typeof b.claudeKey === 'string' && b.claudeKey.trim()) { const k = b.claudeKey.trim(), c = await claudeCheck(k); if (!c.ok) err(c.error); keys.claude = k; }
  if (Object.keys(keys).length) { store.saveKeys(keys); state.pausedUntil = 0; }
  store.saveSettings(s);
  setTimeout(tick, 500);
}
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const parts = []; let size = 0;
    req.on('data', (d) => { size += d.length; if (size > max) { reject(Object.assign(new Error('Слишком большой файл'), { status: 413 })); req.destroy(); } else parts.push(d); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}
const send = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' }); res.end(JSON.stringify(data)); };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'), q = url.searchParams, p = url.pathname.replace(/^\/api\/calls\/?/, ''), get = req.method === 'GET';
    const a = await access(req);
    if (!a) return send(res, 401, { error: 'Необходимо войти в аккаунт' });
    // the web phone of the signed-in employee: his own extension only
    if (p === 'phone' || p === 'phone/state') {
      if (!a.admin && !a.sales) return send(res, 403, { error: 'Недостаточно прав для этого действия' });
      const login = String(req.headers['oai-authenticated-user-email'] || '').split('@')[0].toLowerCase();
      if (get && p === 'phone') return send(res, 200, { ...(await phoneLogin(a, login)), online: whoOnline() });
      if (!get && p === 'phone/state') {
        const b = JSON.parse((await readBody(req, 2000)).toString('utf8') || '{}'), st = ['online', 'talk'].includes(b.state) ? b.state : '';
        if (st) online.set(login, { name: a.name || login, ext: extOf(store.settings().ext, login, a.name, a.staffId, a.admin ? store.settings().owner : ''), state: st, at: Date.now() }); else online.delete(login);
        return send(res, 200, { online: whoOnline() });
      }
    }
    // «Позвонить» through «Мои звонки»: the employee's own smartphone dials the number (his «m<id>» in «номер=сотрудник»)
    if (p === 'dial') {
      if (!a.admin && !a.sales) return send(res, 403, { error: 'Недостаточно прав для этого действия' });
      const s = store.settings(), login = String(req.headers['oai-authenticated-user-email'] || '').split('@')[0].toLowerCase();
      if (s.pbx.kind !== 'moizvonki' || s.pbx.on === false) return send(res, 200, { off: '«Мои звонки» не подключены' });
      const sig = JSON.stringify(s.pbx);
      if (station.of !== sig) station = { of: sig, pbx: pbxOf(s) };
      if (!mzUsers.length && station.pbx?.users) mzUsers = await station.pbx.users().catch(() => []);
      const ext = extOf(s.ext, login, a.name, a.staffId, a.admin ? s.owner : ''), user = mzUsers.find((u) => u.code === ext);
      if (!user) return send(res, 200, { off: 'Ваш телефон не привязан: «Аудио-аналитика» → «Настройки» → «m<номер>=сотрудник»' });
      if (get) return send(res, 200, { on: true, name: user.name });
      const to = phoneOf(JSON.parse((await readBody(req, 2000)).toString('utf8') || '{}').to);
      if (!to) return send(res, 400, { error: 'Проверьте номер телефона' });
      try { await station.pbx.dial(user.email, to); } catch (e) { return send(res, 502, { error: e.message }); }
      log('dial', user.code, to.slice(0, 6) + '…');
      return send(res, 200, { ok: true });
    }
    // «Чеки через Telegram»: whoever may write cash, expenses or a warehouse links his own Telegram and sends receipts; the owner
    // and those who may write expenses confirm them; the owner sets the bot's token
    if (p === 'receipts' || p.startsWith('receipts/')) {
      if (!a.receipts) return send(res, 403, { error: 'Недостаточно прав для этого действия' });
      const person = { id: String(req.headers['oai-authenticated-user-id']), email: String(req.headers['oai-authenticated-user-email']) };
      const confirmer = a.admin || a.receiptsConfirm;
      const status = () => ({ ...bot.info(), tokenSet: !!store.keys().telegram, ai: !!store.keys().gemini, admin: a.admin, confirm: confirmer, waiting: confirmer ? bot.waiting() : 0, linked: bot.linked(person) });
      // the confirming person's own view of the app: rights, products, kinds of expenses (the plan is made with them)
      const ctxOf = async () => { const c = await bot.appContext(person); if (!c.rights.expenses) throw Object.assign(new Error('Недостаточно прав для этого действия'), { status: 403 }); return c; };
      try {
        if (get && p === 'receipts') return send(res, 200, status());
        if (get && p === 'receipts/list') { if (!confirmer) return send(res, 403, { error: 'Недостаточно прав для этого действия' }); const c = await ctxOf(); return send(res, 200, { categories: c.categories, today: c.today, products: c.products, receipts: bot.list(c, q.get('all') === '1') }); }
        if (get && p === 'receipts/photo') {
          if (!confirmer) return send(res, 403, { error: 'Недостаточно прав для этого действия' });
          const ph = bot.photo(q.get('id'), q.get('n'));
          if (!ph) return send(res, 404, { error: 'Фото не найдено' });
          res.writeHead(200, { 'Content-Type': ph.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
          return fs.createReadStream(ph.file).pipe(res);
        }
        if (get) return send(res, 404, { error: 'Не найдено' });
        const b = JSON.parse((await readBody(req, 60_000)).toString('utf8') || '{}') ?? {};
        if (p === 'receipts/link') {
          if (!bot.info().on) return send(res, 400, { error: 'Бот ещё не подключён' });
          return send(res, 200, bot.linkCode(person, a.name || person.email));
        }
        if (p === 'receipts/unlink') { bot.unlink(person); return send(res, 200, status()); }
        if (['receipts/confirm', 'receipts/reject', 'receipts/reread'].includes(p)) {
          if (!confirmer) return send(res, 403, { error: 'Недостаточно прав для этого действия' });
          const c = await ctxOf(), id = String(b.id ?? '');
          if (p === 'receipts/reread') return send(res, 200, await bot.reread(id, c));
          if (p === 'receipts/reject') return send(res, 200, await bot.reject(id, c, b.reason));
          const date = /^\d{4}-\d\d-\d\d$/.test(String(b.date ?? '')) ? b.date : '', category = String(b.category ?? '').trim().slice(0, 60);
          return send(res, 200, await bot.confirm(id, person, c, { date, category, total: Number(b.total), withNew: b.withNew === true, manual: manualOf(b.manual) }));
        }
        if (p === 'receipts/token') {
          if (!a.admin) return send(res, 403, { error: 'Недостаточно прав для этого действия' });
          const token = String(b?.token ?? '').trim(), old = store.keys().telegram;
          if (token && !/^\d{5,15}:[A-Za-z0-9_-]{30,60}$/.test(token)) return send(res, 400, { error: 'Проверьте токен: его выдаёт @BotFather, вид 123456789:AA…' });
          try { await bot.start(token); } catch (e) { await bot.start(old).catch(() => {}); return send(res, 400, { error: 'Telegram не принял токен' + (e.code === 401 ? '' : ': ' + e.message) }); }
          store.saveKeys({ telegram: token });
          log('receipts bot token', token ? 'set' : 'removed');
          return send(res, 200, status());
        }
      } catch (e) { return send(res, e.status === 403 ? 403 : e.status === 404 ? 404 : 400, { error: e.status ? e.message : 'Ошибка: ' + String(e.message).slice(0, 200) }); }
      return send(res, 404, { error: 'Не найдено' });
    }
    // a seller without the analytics right sees the calls of his own leads only
    const full = a.admin || a.calls, mine = full ? null : a.leads ?? [];
    if (!full && !mine.length) return send(res, 403, { error: 'Недостаточно прав для этого действия' });
    const own = (c) => c && (full || (c.lead && mine.includes(c.lead)));
    const json = async () => { const b = JSON.parse((await readBody(req, 200_000)).toString('utf8') || '{}'); return b && typeof b === 'object' ? b : {}; };

    if (get && p === 'list') return send(res, 200, listCalls(q, mine));
    if (get && p === 'one') {
      const c = db.prepare(`SELECT ${LIST}, transcript, voice, review, cost, note FROM calls WHERE id=?`).get(q.get('id') ?? '');
      if (!own(c)) return send(res, 404, { error: 'Звонок не найден' });
      let review = null; try { review = c.review ? JSON.parse(c.review) : null; } catch {}
      return send(res, 200, { ...c, review, cost: a.admin ? c.cost : undefined });
    }
    if (get && p === 'rec') {
      const c = db.prepare('SELECT * FROM calls WHERE id=?').get(q.get('id') ?? '');
      if (!own(c)) return send(res, 404, { error: 'Звонок не найден' });
      let file = c.rec && fs.existsSync(c.rec) ? c.rec : '';
      if (!file && c.src === 'pbx') {
        const pbx = station.pbx ?? pbxOf(store.settings(), true), audio = pbx ? await pbx.recording(c).catch(() => null) : null;
        if (audio) { file = store.recFile(c.id, c.started); fs.writeFileSync(file, audio); db.prepare('UPDATE calls SET rec=? WHERE id=?').run(file, c.id); }
      }
      if (!file) return send(res, 404, { error: 'Запись не найдена' });
      const size = fs.statSync(file).size, type = MIME[path.extname(file).slice(1).toLowerCase()] ?? 'audio/mpeg', m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
      const head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' };
      if (m && (m[1] || m[2])) {
        const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
        if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
        res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
        return fs.createReadStream(file, { start, end }).pipe(res);
      }
      res.writeHead(200, { ...head, 'Content-Length': size });
      return fs.createReadStream(file).pipe(res);
    }
    if (!full) return send(res, 403, { error: 'Недостаточно прав для этого действия' });
    if (get && p === 'stats') {
      const [from, to] = period(q);
      const rows = db.prepare(`SELECT ${LIST}, review FROM calls WHERE started>=? AND started<?`).all(from, to);
      return send(res, 200, { ...callStats(rows), names: { CRITERIA: Object.fromEntries(CRITERIA.map(([k, n]) => [k, n])), TYPES, RESULTS, OBJECTIONS, SOURCES, TOPICS } });
    }
    if (!get && (p === 'wrong' || p === 'listened')) {
      const b = await json();
      db.prepare(`UPDATE calls SET ${p}=? WHERE id=?`).run(b.value === false ? 0 : 1, String(b.id ?? ''));
      return send(res, 200, { ok: true });
    }
    if (!a.admin) return send(res, 403, { error: 'Недостаточно прав для этого действия' });
    if (!get && p === 'advisor/say') {
      // the adviser's answer said aloud (asked apart, so the written answer is on the screen at once)
      const b = await json(), key = store.keys().gemini, text = String(b.text ?? '').trim();
      if (!key || !text) return send(res, 400, { error: 'Нечего озвучить' });
      const v = await speak(key, text, b.lang === 'ru' ? 'ru' : 'uz');
      if (!v.ok) return send(res, 502, { error: v.error });
      store.spend(SPEAK_MODEL, v.tin, v.tout, tokensCost(SPEAK_MODEL, v.tin, v.tout));
      return send(res, 200, { audio: v.wav });
    }
    if (!get && p === 'advisor') {
      // the head talks to the AI adviser: a written question, or a voice message (wav, base64) with a spoken answer
      const b = JSON.parse((await readBody(req, 4_500_000)).toString('utf8') || '{}'), key = store.keys().gemini;
      if (!key) return send(res, 400, { error: 'Не указан ключ Gemini (Аудио-аналитика → Настройки)' });
      const turns = (Array.isArray(b.turns) ? b.turns : []).filter((t) => t && typeof t.text === 'string' && t.text.trim()).slice(-16);
      const audio = typeof b.audio === 'string' && b.audio.length > 2000 ? b.audio : '';
      if (!audio && turns.at(-1)?.role !== 'user') return send(res, 400, { error: 'Напишите вопрос' });
      // after a removal the page asks for fresh facts: the codes move when a child is gone
      if (b.fresh === true) factsAt = 0;
      if (Date.now() - factsAt > 60_000) {
        const r = await fetch(APP + '/api/calls-hook?facts=1', { headers: { 'x-namuna-calls': SECRET }, signal: AbortSignal.timeout(30_000) });
        if (!r.ok) return send(res, 502, { error: 'Не удалось собрать сводку сада' });
        const j = await r.json(); factsText = String(j.text ?? ''); factsNames = j.names && typeof j.names === 'object' ? j.names : {}; factsIds = j.ids && typeof j.ids === 'object' ? j.ids : {}; factsAt = Date.now();
      }
      const lang = b.lang === 'ru' ? 'ru' : 'uz', voice = b.voice === true;
      // the AI sees codes only: names typed by the head (and the names in earlier answers) go as codes, the answer comes back with names
      const r = await advise(key, { lang, facts: factsText, turns: turns.map((t) => ({ ...t, text: codesIn(t.text, factsNames) })), audio, mime: 'audio/wav', voice });
      if (!r.ok) return send(res, r.status === 400 ? 400 : 502, { error: r.error });
      store.spend(ADVISE_MODEL, r.tin, r.tout, tokensCost(ADVISE_MODEL, r.tin, r.tout));
      // a child to remove goes to the page as its card id + name; the page asks the owner and removes through its own owner-only action
      const remove = r.remove && factsIds[r.remove] ? { id: factsIds[r.remove], name: factsNames[r.remove] || r.remove, confirmed: r.confirmed } : undefined;
      return send(res, 200, { heard: namesIn(r.heard, factsNames), answer: namesIn(r.answer, factsNames), remove });
    }
    if (get && p === 'settings') return send(res, 200, publicSettings());
    if (!get && p === 'settings') { await saveSettings(await json()); return send(res, 200, publicSettings()); }
    if (!get && p === 'redo') {
      const b = await json();
      const n = db.prepare("UPDATE calls SET ai='wait', tries=0, ai_error='', ai_at=0 WHERE id=? AND status='answered'").run(String(b.id ?? '')).changes;
      state.pausedUntil = 0; setTimeout(tick, 300);
      return send(res, n ? 200 : 404, n ? { ok: true } : { error: 'Звонок не найден' });
    }
    if (!get && p === 'upload') {
      // a recording made outside the station (a handheld telephone): the same road as a station call
      const name = decodeURIComponent(String(req.headers['x-file-name'] ?? 'call.mp3')), ext = path.extname(name).slice(1).toLowerCase();
      if (!Object.hasOwn(MIME, ext)) return send(res, 400, { error: 'Файл записи: mp3, m4a, wav, ogg, aac или amr' });
      const at = String(req.headers['x-call-at'] ?? ''), stamp = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at) && at <= localStamp(Date.now() / 1000) ? at : localStamp(Date.now() / 1000);
      const audio = await readBody(req, 5 * 1024 * 1024);
      if (audio.length < 2000) return send(res, 400, { error: 'Файл пустой' });
      const id = 'file:' + crypto.randomUUID(), started = Date.parse(stamp + ':00Z') / 1000 - 5 * 3600, file = store.recFile(id, started, ext);
      fs.writeFileSync(file, audio);
      const talk = Math.max(Number(req.headers['x-call-sec']) || 0, store.settings().minSec);
      addCall({ id, src: 'file', dir: req.headers['x-call-dir'] === 'out' ? 'out' : 'in', started, phone: phoneOf(req.headers['x-call-phone']), who: a.staffId || '', talk, status: 'answered', rec: file }, 0);
      setTimeout(tick, 300);
      return send(res, 200, { id });
    }
    send(res, 404, { error: 'Не найдено' });
  } catch (e) {
    if (!e.status) log('request failed:', e.message);
    if (!res.headersSent) send(res, e.status ?? 500, { error: e.status ? e.message : 'Ошибка сервиса звонков' });
  }
}).listen(PORT, '127.0.0.1', () => {
  log(`namuna-calls on 127.0.0.1:${PORT} -> app ${APP}`); setInterval(tick, 20_000); setTimeout(tick, 2000);
  // NAMUNA_RECEIPT_BOT=0 on a test copy: one bot token answers in one place only
  const token = store.keys().telegram;
  if (token && process.env.NAMUNA_RECEIPT_BOT !== '0') bot.start(token).catch((e) => log('receipts bot not started:', e.message));
});
