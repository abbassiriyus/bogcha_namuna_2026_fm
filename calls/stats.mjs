// The figures of «Аудио-аналитика» for a period, counted from the calls of that period.
import { CRITERIA, OBJECTIONS, RESULTS, SOURCES, TOPICS, TYPES } from './ai.mjs';

const tally = (names) => { const m = new Map(Object.keys(names).map((k) => [k, 0])); return { add: (k) => { if (m.has(k)) m.set(k, m.get(k) + 1); }, out: () => [...m].map(([key, n]) => ({ key, name: names[key], n })).filter((x) => x.n).sort((a, b) => b.n - a.n) }; };

/** rows: {started, stamp, dir, status, talk, wait, who, ext, known, ai, score, complaint, back_at, wrong, review (JSON text)} */
export function callStats(rows) {
  const t = { total: rows.length, in: 0, out: 0, answered: 0, missed: 0, missedOpen: 0, noanswer: 0, talkSec: 0, waitSum: 0, waitN: 0, analysed: 0, scoreSum: 0, scoreN: 0, complaints: 0, newLeads: 0 };
  const grid = () => Array.from({ length: 7 }, () => Array(24).fill(0));
  const days = new Map(), hours = grid(), hoursOut = grid(), ops = new Map(), missing = new Map();
  const types = tally(TYPES), results = tally(RESULTS), objections = tally(OBJECTIONS), sources = tally(SOURCES), topics = tally(TOPICS);
  const crit = new Map(CRITERIA.map(([k, name]) => [k, { key: k, name, sum: 0, n: 0 }]));
  for (const c of rows) {
    const day = c.stamp.slice(0, 10), d = days.get(day) ?? { day, in: 0, out: 0, missed: 0 };
    days.set(day, d);
    const wd = new Date(day + 'T00:00:00Z').getUTCDay(), hr = Number(c.stamp.slice(11, 13));
    if (c.dir === 'in') { t.in++; if (c.status === 'answered') d.in++; hours[wd][hr]++; } else { t.out++; d.out++; hoursOut[wd][hr]++; }
    if (c.status === 'answered') { t.answered++; t.talkSec += c.talk; if (c.dir === 'in' && c.wait > 0) { t.waitSum += c.wait; t.waitN++; } }
    if (c.status === 'missed') { t.missed++; d.missed++; if (!c.back_at) t.missedOpen++; }
    if (c.status === 'noanswer') t.noanswer++;
    if (c.known === 'new') t.newLeads++;
    const who = c.who || (c.ext ? 'ext:' + c.ext : '');
    const o = who ? ops.get(who) ?? { who: c.who, ext: c.ext, calls: 0, answered: 0, talk: 0, scoreSum: 0, scoreN: 0, mistakes: 0 } : null;
    if (o) { ops.set(who, o); o.calls++; if (c.status === 'answered') { o.answered++; o.talk += c.talk; } }
    if (c.ai !== 'done' || c.wrong) continue;
    let r; try { r = JSON.parse(c.review); } catch { continue; }
    t.analysed++;
    if (typeof r.score === 'number') { t.scoreSum += r.score; t.scoreN++; if (o) { o.scoreSum += r.score; o.scoreN++; } }
    if (o) o.mistakes += (r.mistakes ?? []).length;
    if (r.complaint) t.complaints++;
    types.add(r.type); results.add(r.result); if (r.objection) objections.add(r.objection); if (r.source) sources.add(r.source);
    for (const k of r.topics ?? []) topics.add(k);
    for (const m of r.missing ?? []) { const key = m.name.toLowerCase(), x = missing.get(key) ?? { name: m.name, n: 0, quotes: [] }; missing.set(key, x); x.n++; if (m.quote && x.quotes.length < 3) x.quotes.push(m.quote); }
    for (const x of r.criteria ?? []) if (typeof x.score === 'number' && crit.has(x.key)) { const k = crit.get(x.key); k.sum += x.score; k.n++; }
  }
  return {
    totals: { ...t, avgScore: t.scoreN ? Math.round(t.scoreSum / t.scoreN) : null, avgWait: t.waitN ? Math.round(t.waitSum / t.waitN) : null },
    days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)), hours, hoursOut,
    types: types.out(), results: results.out(), objections: objections.out(), sources: sources.out(), topics: topics.out(),
    missing: [...missing.values()].sort((a, b) => b.n - a.n).slice(0, 30),
    criteria: [...crit.values()].map((k) => ({ key: k.key, name: k.name, n: k.n, avg: k.n ? Math.round((k.sum / k.n) * 10) / 10 : null })),
    operators: [...ops.values()].map((o) => ({ who: o.who, ext: o.ext, calls: o.calls, answered: o.answered, talk: o.talk, n: o.scoreN, avgScore: o.scoreN ? Math.round(o.scoreSum / o.scoreN) : null, mistakes: o.mistakes })).sort((a, b) => b.calls - a.calls),
  };
}
