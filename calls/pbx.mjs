// The telephone station. Two adapters — onlinePBX (HTTP API 2) and Clicalls (the calls panel of clinics.uz, read with a login);
// another station is one more object of the same shape:
//   check() -> null | error text;  history(fromUnix, toUnix) -> calls;  recording(call) -> Buffer | null
//   every — seconds between two readings (default 20);  lag — how far back each reading looks, seconds (default 180)
import { phoneOf } from './store.mjs';

const API = 'https://api2.onlinepbx.ru';

/** An onlinePBX history record -> our call; null for inner calls and broken records. */
export function mapOnlinePbx(c) {
  if (!c?.uuid || !c.start_stamp) return null;
  const dir = c.accountcode === 'inbound' ? 'in' : c.accountcode === 'outbound' ? 'out' : '';
  if (!dir) return null;
  const users = (c.events ?? []).filter((e) => e.type === 'user');
  const answered = users.find((e) => e.answered_stamp);
  const start = Number(c.start_stamp), talk = Number(c.user_talk_time) || 0;
  const ext = dir === 'in' ? String(answered?.number ?? users.at(-1)?.number ?? c.destination_number ?? '') : String(c.caller_id_number ?? '');
  return {
    id: 'onpbx:' + c.uuid, uuid: String(c.uuid), src: 'pbx', dir, started: start,
    phone: phoneOf(dir === 'in' ? c.caller_id_number : c.destination_number),
    ext: /^\d{2,6}$/.test(ext) ? ext : '',
    wait: answered?.answered_stamp ? Math.max(0, answered.answered_stamp - start) : Number(c.duration) || 0,
    talk, status: talk > 0 ? 'answered' : dir === 'in' ? 'missed' : 'noanswer',
  };
}

export function onlinePbx({ domain, key }) {
  let header = '', at = 0;
  // without `new` the station gives the key in use, so another system on the same account is not signed out
  async function auth(force) {
    if (!force && header && Date.now() - at < 6 * 3600e3) return header;
    const r = await fetch(`${API}/${domain}/auth.json`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ auth_key: key }), signal: AbortSignal.timeout(20_000) });
    const j = await r.json().catch(() => ({}));
    if (String(j.status) !== '1' || !j.data?.key_id) throw new Error('АТС не приняла ключ: ' + (j.comment || j.errorCode || 'HTTP ' + r.status));
    header = `${j.data.key_id}:${j.data.key}`; at = Date.now();
    return header;
  }
  async function call(path, params) {
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') body.set(k, String(v));
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await fetch(`${API}/${domain}/${path}`, { method: 'POST', headers: { 'x-pbx-authentication': await auth(attempt > 0), 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(30_000) });
      const j = await r.json().catch(() => ({ status: 0, comment: 'HTTP ' + r.status }));
      if (String(j.status) === '1') return j.data;
      if (j.isNotAuth || r.status === 401 || /auth/i.test(j.errorCode ?? '')) continue;
      throw new Error(`АТС ${path}: ${j.comment || j.errorCode || r.status}`);
    }
    throw new Error('АТС: нет авторизации');
  }
  return {
    async check() { try { await auth(true); return null; } catch (e) { return e.message; } },
    /** The web phone (WebRTC) sign-in of one extension: { host, user, password } or null when the station gives none. */
    async webrtc(ext) { const w = (await call('user/get.json', { num: ext, fields: 'webrtc' }))?.[0]?.webrtc; return w?.host && w.user && w.password ? w : null; },
    async history(from, to) { return ((await call('mongo_history/search.json', { end_stamp_from: from, end_stamp_to: to })) ?? []).map(mapOnlinePbx).filter(Boolean); },
    async recording(c) {
      const url = await call('mongo_history/search.json', { uuid: c.uuid ?? c.id.replace(/^onpbx:/, ''), download: 1 }).catch(() => null);
      if (typeof url !== 'string' || !url.startsWith('http')) return null;
      const r = await fetch(url, { signal: AbortSignal.timeout(90_000) });
      return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    },
  };
}

/** A row of the Clicalls calls list -> our call. An outgoing ring nobody answered is «no answer», not a talk. */
export function mapClicalls(r) {
  if (!r?.row_key || !r.call_ts) return null;
  const dir = r.direction === 'inbound' ? 'in' : r.direction === 'outbound' ? 'out' : '';
  if (!dir) return null;
  const sec = Number(r.duration) || 0, ring = dir === 'out' && r.status?.value === 'filtered'; // the panel's own mark of an outgoing call nobody answered
  const talk = r.source === 'missed' || ring ? 0 : sec, ext = String(r.operator ?? '');
  return { id: 'clicalls:' + r.row_key, src: 'pbx', dir, started: Number(r.call_ts), phone: phoneOf(r.phone), ext: /^\d{2,6}$/.test(ext) ? ext : '', wait: 0, talk, status: talk > 0 ? 'answered' : dir === 'in' ? 'missed' : 'noanswer' };
}
const tashkentDay = (unix) => new Date(unix * 1000 + 5 * 3600e3).toISOString().slice(0, 10);

/** Clicalls has no key: the panel is read as its own pages read it, signed in with the login and the password. Nothing is changed there. */
export function clicalls({ login, password, domain }) {
  const base = 'https://' + (domain || CLICALLS_HOST);
  let jar = {}, signed = false;
  async function raw(method, path, body) {
    const h = { 'User-Agent': 'namuna-calls', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', Cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ') };
    if (jar['XSRF-TOKEN']) h['X-XSRF-TOKEN'] = decodeURIComponent(jar['XSRF-TOKEN']);
    if (body) h['Content-Type'] = 'application/json';
    const r = await fetch(base + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined, redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    for (const c of r.headers.getSetCookie()) { const kv = c.split(';')[0], i = kv.indexOf('='); if (i > 0) jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return r;
  }
  async function signIn() {
    jar = {}; signed = false;
    await (await raw('GET', '/clinic/login')).arrayBuffer();
    const r = await raw('POST', '/clinic/login', { email: login, password, remember: false });
    await r.arrayBuffer();
    const to = r.headers.get('location') ?? '';
    if (r.status === 422 || (r.status >= 300 && r.status < 400 && /\/login/.test(to))) throw new Error('Clicalls не принял логин или пароль');
    if (r.status >= 400) throw new Error('Clicalls: HTTP ' + r.status);
    signed = true;
  }
  async function get(path, asJson = true) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!signed) await signIn();
      const r = await raw('GET', path);
      if (r.status === 401 || r.status === 419 || (r.status >= 300 && r.status < 400 && /\/login/.test(r.headers.get('location') ?? ''))) { await r.arrayBuffer(); signed = false; continue; }
      if (!asJson) return r;
      if (!r.ok) { await r.arrayBuffer(); throw new Error('Clicalls: HTTP ' + r.status); }
      return r.json();
    }
    throw new Error('Clicalls: нет авторизации');
  }
  return {
    every: 300, lag: 6 * 3600, // the panel shows a call some minutes after it ended, and is a web page, not an API: read it rarely
    async check() { try { await signIn(); return null; } catch (e) { return e.message; } },
    async history(from, to) {
      const out = [];
      for (let page = 1, last = 1; page <= last && page <= 400; page++) {
        const j = await get(`/clinic/calls/list?range=custom&from=${tashkentDay(from)}&to=${tashkentDay(to)}&channel=all&segment=all&page=${page}`);
        last = Number(j.last_page) || 1;
        for (const row of j.data ?? []) { const c = mapClicalls(row); if (c && c.started >= from && c.started <= to) out.push(c); }
      }
      return out;
    },
    async recording(c) {
      const m = /^clicalls:record:(\d+)$/.exec(c.id);
      if (!m) return null;
      const r = await get(`/clinic/calls/${m[1]}/audio`, false), to = r.headers.get('location');
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      await r.arrayBuffer();
      if (!to || !to.startsWith('https://')) return null;
      const f = await fetch(to, { signal: AbortSignal.timeout(90_000) });
      return f.ok ? Buffer.from(await f.arrayBuffer()) : null;
    },
  };
}

// ───── «Мои звонки» (moizvonki.ru): the staff's own smartphones ─────
// Its Android application records every call of the telephone and uploads it to the account; one account key reads every
// user's calls (supervised) and, given a user's e-mail, starts a call on that user's telephone (calls.make_call).
// A user of the account is «m<id>» in «номер=сотрудник». The account keeps a recording one month only: the service
// downloads it at once (server.mjs fetchRecordings). API: https://www.moizvonki.ru/guide/api/
export const mzHost = (d) => { const h = String(d ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''); return /^[a-z0-9-]{2,60}$/.test(h) ? h + '.moizvonki.ru' : /^[a-z0-9-]{2,60}\.moizvonki\.ru$/.test(h) ? h : ''; };
const tail9 = (n) => String(n ?? '').replace(/\D/g, '').slice(-9);
/** A recording link of the account itself, never another address. */
// NAMUNA_MZ_API: the test stand's stand-in for the account (an http address on this computer), never set on live
const MZ_TEST = process.env.NAMUNA_MZ_API || '';
export function mzRecUrl(u) { try { const x = new URL(String(u)); return (x.protocol === 'https:' && /(^|\.)moizvonki\.ru$/.test(x.hostname)) || (MZ_TEST && x.origin === new URL(MZ_TEST).origin) ? x.href : ''; } catch { return ''; } }
/** A call of calls.list -> our call; null for a broken record and for a call between the kindergarten's own telephones. */
export function mapMoizvonki(c, own = new Set()) {
  if (!c?.db_call_id || !c.start_time) return null;
  if (own.has(tail9(c.client_number))) return null;
  const dir = Number(c.direction) === 1 ? 'out' : 'in', start = Number(c.start_time), end = Number(c.end_time) || 0, answer = Number(c.answer_time) || 0;
  const talk = Number(c.answered) ? Math.max(0, Number(c.duration) || 0) : 0;
  return {
    id: 'mz:' + c.db_call_id, src: 'pbx', dir, started: start, phone: phoneOf(c.client_number), ext: c.user_id ? 'm' + c.user_id : '',
    // an older application gives no answer time: the ringing is the call's length without the talk
    wait: talk > 0 ? (answer > start ? answer - start : Math.max(0, end - start - talk)) : Math.max(0, end - start),
    talk, status: talk > 0 ? 'answered' : dir === 'in' ? 'missed' : 'noanswer', recUrl: talk > 0 ? mzRecUrl(c.recording) : '',
  };
}
export function moizvonki({ domain, login, key }) {
  const host = mzHost(domain);
  let users = [], usersAt = 0, deepAt = 0;
  async function call(action, params = {}, as = login) {
    const r = await fetch(MZ_TEST || `https://${host}/api/v1`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_name: as, api_key: key, action, ...params }), signal: AbortSignal.timeout(30_000) });
    const t = await r.text();
    if (r.status === 401 || r.status === 403) throw new Error('«Мои звонки» не приняли e-mail администратора или ключ API');
    if (!r.ok) throw new Error(`«Мои звонки» ${action}: HTTP ${r.status} ${t.slice(0, 120)}`);
    try { return JSON.parse(t); } catch { throw new Error(`«Мои звонки» ${action}: непонятный ответ`); }
  }
  async function list() {
    if (Date.now() - usersAt < 600_000 && users.length) return users;
    const j = await call('company.list_employee');
    if (!Array.isArray(j.results)) throw new Error('«Мои звонки» не приняли e-mail администратора или ключ API');
    users = j.results.map((u) => ({ code: 'm' + u.id, id: Number(u.id), name: String(u.display_name ?? ''), email: String(u.email ?? ''), active: u.active !== false })); usersAt = Date.now();
    return users;
  }
  return {
    every: 30, lag: 2 * 86400, // a telephone without the internet uploads its calls later (8 days seen): every half hour 10 days are read again
    users: list,
    async check() { try { if (!host || !login || !key) return 'Укажите адрес кабинета, e-mail администратора и ключ API'; usersAt = 0; await list(); return null; } catch (e) { return e.message; } },
    async history(from, to) {
      if (Date.now() - deepAt > 1800_000) { from = Math.min(from, to - 10 * 86400); deepAt = Date.now(); }
      const rows = [];
      for (let offset = 0, page = 0; page < 300; page++) {
        const j = await call('calls.list', { from_date: from, to_date: to, from_offset: offset, max_results: 100, supervised: 1 });
        if (!Array.isArray(j.results)) throw new Error('«Мои звонки»: список звонков не получен');
        rows.push(...j.results);
        if (!j.results.length || !(Number(j.results_remains) > 0)) break;
        offset = Number(j.results_next_offset) || offset + j.results.length;
      }
      // the SIM cards of the kindergarten's telephones: a call from one to another is not a parent's
      const own = new Set(rows.map((c) => tail9(c.src_number)).filter((x) => x.length === 9));
      return rows.map((c) => mapMoizvonki(c, own)).filter(Boolean);
    },
    async recording(c) {
      const url = mzRecUrl(c.rec_url ?? c.recUrl);
      if (!url) return null;
      const r = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    },
    /** The telephone of the employee with this account e-mail dials the number. */
    async dial(email, to) { await call('calls.make_call', { to: String(to) }, email); },
  };
}

export const CLICALLS_HOST = 'clicalls.clinics.uz';
export const PBX_KINDS = { none: 'Не подключена', onlinepbx: 'onlinePBX', clicalls: 'Clicalls (clinics.uz)', moizvonki: '«Мои звонки» (смартфоны сотрудников)' };
/** The connected station, or null: not connected, or taking calls is switched off. */
export function pbxOf(s, evenOff = false) {
  const p = s.pbx ?? {};
  if (p.on === false && !evenOff) return null;
  if (p.kind === 'onlinepbx' && p.domain && p.key) return onlinePbx(p);
  if (p.kind === 'clicalls' && p.login && p.password) return clicalls(p);
  if (p.kind === 'moizvonki' && p.domain && p.login && p.key) return moizvonki(p);
  return null;
}
/** A station shared with another organisation: only the calls of the kindergarten's own extensions are taken. */
export const ours = (s, c) => !s.pbx?.only?.length || s.pbx.only.includes(c.ext);
