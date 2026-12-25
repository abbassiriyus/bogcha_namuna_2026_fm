// The service's own files (never in the repository): keys.json, settings.json, calls.sqlite, rec/<yyyy-mm>/<id>.<ext>.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DEFAULTS = {
  pbx: { kind: 'none', domain: '', key: '', login: '', password: '', only: [], on: true }, // only: the kindergarten's extensions on a shared station; on: take calls
  enabled: true, // AI hears and grades the recordings
  actions: true, // AI fills the lead card and sets the next task
  minSec: 15, // shorter talks are not sent to AI
  maxPerDay: 300,
  fromDate: '', // calls before this day are not taken from the PBX (set at the first connection)
  hearModel: 'gemini-3.8-flash',
  gradeModel: 'claude-haiku-5-5',
  lang: 'uz', // the language of the analysis texts
  ext: {}, // PBX extension -> staff id of the kindergarten
  owner: '@owner', // who gets a new lead when the extension is not in the list
};

export function openStore(dir) {
  fs.mkdirSync(path.join(dir, 'rec'), { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'calls.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY, src TEXT NOT NULL, dir TEXT NOT NULL, started INTEGER NOT NULL, stamp TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '', ext TEXT NOT NULL DEFAULT '', who TEXT NOT NULL DEFAULT '',
      wait INTEGER NOT NULL DEFAULT 0, talk INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL,
      rec TEXT NOT NULL DEFAULT '', lead TEXT NOT NULL DEFAULT '', child TEXT NOT NULL DEFAULT '', known TEXT NOT NULL DEFAULT '',
      crm INTEGER NOT NULL DEFAULT 0, crm2 INTEGER NOT NULL DEFAULT 0,
      ai TEXT NOT NULL DEFAULT '', tries INTEGER NOT NULL DEFAULT 0, ai_error TEXT NOT NULL DEFAULT '', ai_at INTEGER NOT NULL DEFAULT 0,
      transcript TEXT NOT NULL DEFAULT '', voice TEXT NOT NULL DEFAULT '', review TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '',
      score INTEGER, type TEXT NOT NULL DEFAULT '', result TEXT NOT NULL DEFAULT '', complaint TEXT NOT NULL DEFAULT '',
      wrong INTEGER NOT NULL DEFAULT 0, listened INTEGER NOT NULL DEFAULT 0, cost REAL NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '');
    CREATE INDEX IF NOT EXISTS calls_started ON calls (started);
    CREATE INDEX IF NOT EXISTS calls_phone ON calls (phone, started);
    CREATE INDEX IF NOT EXISTS calls_lead ON calls (lead);
    CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS spend (day TEXT NOT NULL, model TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, tin INTEGER NOT NULL DEFAULT 0, tout INTEGER NOT NULL DEFAULT 0, cost REAL NOT NULL DEFAULT 0, PRIMARY KEY (day, model));`);
  // 22.12: the station's link to a recording (taken into rec/ at once: «Мои звонки» keeps it one month) and the tries to take it
  const cols = new Set(db.prepare('PRAGMA table_info(calls)').all().map((c) => c.name));
  if (!cols.has('rec_url')) db.exec("ALTER TABLE calls ADD COLUMN rec_url TEXT NOT NULL DEFAULT ''");
  if (!cols.has('rec_try')) db.exec('ALTER TABLE calls ADD COLUMN rec_try INTEGER NOT NULL DEFAULT 0');
  const json = (name, dflt) => { try { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch { return dflt; } };
  const save = (name, value) => { const f = path.join(dir, name); fs.writeFileSync(f + '.tmp', JSON.stringify(value, null, 1)); fs.renameSync(f + '.tmp', f); };
  return {
    db, dir,
    settings() { const s = json('settings.json', {}); return { ...DEFAULTS, ...s, pbx: { ...DEFAULTS.pbx, ...(s.pbx ?? {}) }, ext: { ...(s.ext ?? {}) } }; },
    saveSettings(s) { save('settings.json', s); },
    keys() { const k = json('keys.json', {}); return { gemini: String(k.gemini ?? '').trim(), claude: String(k.claude ?? '').trim(), telegram: String(k.telegram ?? '').trim() }; },
    saveKeys(k) { save('keys.json', { ...json('keys.json', {}), ...k, at: new Date().toISOString() }); },
    /** The word the app and this service know each other by (the app gets it at its start, see start-app.cmd). */
    secret() {
      const f = path.join(dir, 'hook-secret.txt');
      try { const v = fs.readFileSync(f, 'utf8').trim(); if (v.length >= 32) return v; } catch {}
      const v = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(f, v); return v;
    },
    kv(k, v) {
      if (v === undefined) return db.prepare('SELECT v FROM kv WHERE k=?').get(k)?.v ?? '';
      db.prepare('INSERT INTO kv (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, String(v));
    },
    recFile(id, started, ext = 'mp3') {
      const d = new Date(started * 1000 + 5 * 3600e3).toISOString().slice(0, 7), folder = path.join(dir, 'rec', d);
      fs.mkdirSync(folder, { recursive: true });
      return path.join(folder, id.replace(/[^A-Za-z0-9_.-]/g, '_') + '.' + ext);
    },
    spend(model, tin, tout, cost) {
      db.prepare('INSERT INTO spend (day,model,n,tin,tout,cost) VALUES (?,?,1,?,?,?) ON CONFLICT(day,model) DO UPDATE SET n=n+1,tin=tin+excluded.tin,tout=tout+excluded.tout,cost=cost+excluded.cost')
        .run(localStamp(Date.now() / 1000).slice(0, 10), model, tin, tout, cost);
    },
  };
}

/** Tashkent time (UTC+5, no summer time) of a unix second: 'YYYY-MM-DDTHH:MM'. */
export const localStamp = (unix) => new Date(unix * 1000 + 5 * 3600e3).toISOString().slice(0, 16);
/** The unix second of a Tashkent day's start. */
export const dayStart = (day) => Date.parse(day + 'T00:00:00Z') / 1000 - 5 * 3600;
/** A phone as the CRM keeps it: +998901234567 (nine digits get the country code); '' for hidden / short numbers. */
export function phoneOf(raw) {
  const d = String(raw ?? '').replace(/\D/g, '');
  if (d.length < 9) return '';
  return d.length === 9 ? '+998' + d : '+' + d;
}
