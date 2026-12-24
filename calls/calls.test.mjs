// node --test calls.test.mjs — the parts of the calls service that need neither the station nor the AI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { phoneOf, localStamp, dayStart } from './store.mjs';
import { mapOnlinePbx, mapClicalls, mapMoizvonki, mzHost, mzRecUrl, ours, pbxOf } from './pbx.mjs';
import { parseReview, tokensCost, waitable } from './ai.mjs';
import { callStats } from './stats.mjs';

test('a telephone number is kept in one form', () => {
  assert.equal(phoneOf('90 123-45-67'), '+998901234567');
  assert.equal(phoneOf('998901234567'), '+998901234567');
  assert.equal(phoneOf('+998 (90) 123 45 67'), '+998901234567');
  assert.equal(phoneOf('101'), '');
  assert.equal(phoneOf(undefined), '');
});
test('the day and the hour are Tashkent ones', () => {
  const start = dayStart('2026-12-14');
  assert.equal(localStamp(start), '2026-12-14T00:00');
  assert.equal(localStamp(start + 86399), '2026-12-14T23:59');
});
test('a station call becomes a call of ours', () => {
  const answered = mapOnlinePbx({ uuid: 'a1', start_stamp: 1000, accountcode: 'inbound', caller_id_number: '998901234567', destination_number: '5200', user_talk_time: 95, duration: 110,
    events: [{ type: 'user', number: '101' }, { type: 'user', number: '102', answered_stamp: 1012 }] });
  assert.deepEqual({ id: answered.id, dir: answered.dir, phone: answered.phone, ext: answered.ext, wait: answered.wait, talk: answered.talk, status: answered.status },
    { id: 'onpbx:a1', dir: 'in', phone: '+998901234567', ext: '102', wait: 12, talk: 95, status: 'answered' });
  const missed = mapOnlinePbx({ uuid: 'a2', start_stamp: 1000, accountcode: 'inbound', caller_id_number: '901234567', user_talk_time: 0, duration: 25, events: [{ type: 'user', number: '101' }] });
  assert.equal(missed.status, 'missed'); assert.equal(missed.ext, '101'); assert.equal(missed.wait, 25);
  const out = mapOnlinePbx({ uuid: 'a3', start_stamp: 1000, accountcode: 'outbound', caller_id_number: '101', destination_number: '901234567', user_talk_time: 0 });
  assert.equal(out.status, 'noanswer'); assert.equal(out.ext, '101'); assert.equal(out.phone, '+998901234567');
  assert.equal(mapOnlinePbx({ uuid: 'a4', start_stamp: 1000, accountcode: 'local' }), null, 'a call between the staff is not ours');
  assert.equal(mapOnlinePbx({ start_stamp: 1000, accountcode: 'inbound' }), null);
});
test('a Clicalls row becomes a call of ours', () => {
  const talk = mapClicalls({ row_key: 'record:348176', source: 'record', record_id: 348176, call_ts: 1797232857, phone: '+998998664985', direction: 'outbound', operator: '101', duration: 39, status: { value: 'resolved' } });
  assert.deepEqual(talk, { id: 'clicalls:record:348176', src: 'pbx', dir: 'out', started: 1797232857, phone: '+998998664985', ext: '101', wait: 0, talk: 39, status: 'answered' });
  assert.equal(mapClicalls({ row_key: 'missed:43177', source: 'missed', call_ts: 1797259884, phone: '+998880111999', direction: 'inbound', operator: null, duration: null }).status, 'missed');
  const ring = mapClicalls({ row_key: 'record:1', source: 'record', call_ts: 1797259884, phone: '+998880111999', direction: 'outbound', operator: '101', duration: 5, status: { value: 'filtered' } });
  assert.equal(ring.status, 'noanswer'); assert.equal(ring.talk, 0);
  assert.equal(mapClicalls({ row_key: 'record:2', call_ts: 1, direction: 'internal' }), null);
  assert.equal(mapClicalls({ source: 'record' }), null);
});
test('a shared station: only our extensions, and the switch', () => {
  assert.equal(ours({ pbx: { only: [] } }, { ext: '101' }), true);
  assert.equal(ours({ pbx: { only: ['110'] } }, { ext: '101' }), false);
  assert.equal(ours({ pbx: { only: ['110'] } }, { ext: '' }), false, 'a missed call nobody took is not known to be ours');
  assert.equal(ours({ pbx: { only: ['110'] } }, { ext: '110' }), true);
  const on = { pbx: { kind: 'clicalls', login: 'a', password: 'b', on: true } };
  assert.ok(pbxOf(on)); assert.equal(pbxOf({ pbx: { ...on.pbx, on: false } }), null); assert.ok(pbxOf({ pbx: { ...on.pbx, on: false } }, true));
  assert.equal(pbxOf({ pbx: { kind: 'clicalls', login: 'a', password: '' } }), null);
  assert.equal(pbxOf({ pbx: { kind: 'none' } }), null);
});
test('the grade is read strictly', () => {
  const r = parseReview({ summary: ' Ona narxni so‘radi ', type: 'new', result: 'visit', objection: 'nonsense', topics: ['price', 'price', 'x'],
    criteria: { greeting: { score: 9.6, comment: 'ok' }, needs: { score: 4 }, info: { score: 'ten' }, tone: { score: 40 } },
    mistakes: [{ quote: 'a', why: '' }, { quote: 'b', why: 'sabab', better: 'c' }], good: ['', 'yaxshi'],
    complaint: { level: 'loud', about: 'x' }, facts: { parent: 'Dilnoza', age: '3 yosh' },
    visit: { date: '2026-12-16', time: '10:00' }, followup: { who: 'op', date: '2026-12-15', time: '09:00' } });
  assert.equal(r.summary, 'Ona narxni so‘radi');
  assert.equal(r.score, 80, 'mean of 10, 4 and 10 — the unreadable one is left out');
  assert.equal(r.objection, ''); assert.deepEqual(r.topics, ['price']);
  assert.equal(r.mistakes.length, 1); assert.deepEqual(r.good, ['yaxshi']); assert.equal(r.complaint, null);
  assert.deepEqual(r.visit, { date: '2026-12-16', time: '10:00' }); assert.equal(r.followup, null, 'a visit is the next step, not a call back as well');
  assert.equal(r.facts.parent, 'Dilnoza');
  assert.equal(parseReview({ type: 'no_talk', criteria: { greeting: { score: 5 } } }).score, null);
  assert.equal(parseReview(null).type, 'other');
  assert.equal(parseReview({ visit: { date: '16.12.2026', time: '10:00' } }).visit, null);
});
test('money and waiting', () => {
  assert.ok(tokensCost('claude-haiku-5-5', 1e6, 0) > 0);
  assert.equal(tokensCost('unknown-model', 1e6, 1e6), 0);
  assert.equal(waitable({ ok: false, status: 429 }), true);
  assert.equal(waitable({ ok: false, status: 400 }), false);
  assert.equal(waitable({ ok: true, status: 200 }), false);
});
test('the figures of a period', () => {
  const day = dayStart('2026-12-14'), review = (score, type, extra = {}) => JSON.stringify(parseReview({ type, result: 'visit', topics: ['price'], criteria: { greeting: { score: score / 10 } }, ...extra }));
  const rows = [
    { id: '1', dir: 'in', started: day + 10 * 3600, stamp: localStamp(day + 10 * 3600), phone: '+998901111111', who: 'a', ext: '101', wait: 8, talk: 120, status: 'answered', ai: 'done', score: 80, type: 'new', known: 'new', wrong: 0, complaint: '', review: review(80, 'new') },
    { id: '2', dir: 'in', started: day + 11 * 3600, stamp: localStamp(day + 11 * 3600), phone: '+998902222222', who: '', ext: '', wait: 20, talk: 0, status: 'missed', ai: '', score: null, known: '', wrong: 0, complaint: '', back_at: null },
    { id: '3', dir: 'in', started: day + 12 * 3600, stamp: localStamp(day + 12 * 3600), phone: '+998903333333', who: '', ext: '', wait: 20, talk: 0, status: 'missed', ai: '', score: null, known: '', wrong: 0, complaint: '', back_at: day + 13 * 3600 },
    { id: '4', dir: 'out', started: day + 13 * 3600, stamp: localStamp(day + 13 * 3600), phone: '+998903333333', who: 'a', ext: '101', wait: 0, talk: 60, status: 'answered', ai: 'done', score: 40, type: 'callback', known: 'lead', wrong: 1, complaint: 'heavy', review: review(40, 'callback') },
  ];
  const s = callStats(rows);
  assert.equal(s.totals.total, 4); assert.equal(s.totals.in, 3); assert.equal(s.totals.out, 1);
  assert.equal(s.totals.missed, 2); assert.equal(s.totals.missedOpen, 1, 'one of the two missed was called back');
  assert.equal(s.totals.newLeads, 1); assert.equal(s.totals.talkSec, 180);
  assert.equal(s.totals.analysed, 1, 'a review marked wrong is out of the figures'); assert.equal(s.totals.avgScore, 80); assert.equal(s.totals.complaints, 0);
  assert.equal(s.days.length, 1); assert.deepEqual({ in: s.days[0].in, out: s.days[0].out, missed: s.days[0].missed }, { in: 1, out: 1, missed: 2 });
  assert.equal(s.hours[1][10], 1, '14.12.2026 is a Monday');
  assert.equal(s.hours[1][13], 0, 'an outgoing call is not in the incoming grid'); assert.equal(s.hoursOut[1][13], 1, 'it is in the outgoing grid');
  assert.equal(s.hoursOut.flat().reduce((a, b) => a + b, 0), 1);
  assert.equal(s.operators.find((o) => o.who === 'a').calls, 2);
});
test('a «Мои звонки» call becomes a call of ours', () => {
  const own = new Set(['901112233']);
  const talk = mapMoizvonki({ db_call_id: 77, direction: 0, user_id: 2, client_number: '+998 90 123 45 67', src_number: '998901112233', start_time: 1000, answer_time: 1009, end_time: 1100, duration: 91, answered: 1, recording: 'https://namuna.moizvonki.ru/rec/77.mp3' }, own);
  assert.deepEqual({ ...talk }, { id: 'mz:77', src: 'pbx', dir: 'in', started: 1000, phone: '+998901234567', ext: 'm2', wait: 9, talk: 91, status: 'answered', recUrl: 'https://namuna.moizvonki.ru/rec/77.mp3' });
  const missed = mapMoizvonki({ db_call_id: 78, direction: 0, user_id: 2, client_number: '901234567', start_time: 1000, answer_time: 0, end_time: 1030, duration: 0, answered: 0, recording: '' }, own);
  assert.equal(missed.status, 'missed'); assert.equal(missed.wait, 30); assert.equal(missed.recUrl, '');
  const out = mapMoizvonki({ db_call_id: 79, direction: 1, user_id: 1, client_number: '901234567', start_time: 1000, end_time: 1020, duration: 0, answered: 0 }, own);
  assert.equal(out.status, 'noanswer'); assert.equal(out.dir, 'out'); assert.equal(out.ext, 'm1');
  // an older application gives no answer time
  assert.equal(mapMoizvonki({ db_call_id: 80, direction: 1, user_id: 1, client_number: '901234567', start_time: 1000, end_time: 1100, duration: 80, answered: 1 }, own).wait, 20);
  assert.equal(mapMoizvonki({ db_call_id: 81, direction: 1, user_id: 1, client_number: '+998901112233', start_time: 1000, duration: 50, answered: 1 }, own), null, 'a call to our own telephone is not a parent');
  assert.equal(mapMoizvonki({ db_call_id: 0, start_time: 1 }), null);
  assert.equal(mapMoizvonki({ db_call_id: 82, direction: 0, user_id: 1, client_number: '901234567', start_time: 1000, duration: 50, answered: 1, recording: 'https://evil.example/x.mp3' }).recUrl, '', 'a recording only from the account itself');
});
test('the «Мои звонки» address is written any way', () => {
  assert.equal(mzHost('namuna'), 'namuna.moizvonki.ru');
  assert.equal(mzHost('https://Namuna.moizvonki.ru/accounts/profile/'), 'namuna.moizvonki.ru');
  assert.equal(mzHost('evil.com'), '');
  assert.equal(mzRecUrl('http://namuna.moizvonki.ru/a.mp3'), '');
  assert.equal(mzRecUrl('https://x.moizvonki.ru.evil.com/a.mp3'), '');
});
test('«Мои звонки» is a station only with the address, the e-mail and the key', () => {
  assert.equal(pbxOf({ pbx: { kind: 'moizvonki', domain: 'namuna.moizvonki.ru', login: 'a@b.uz', key: '' } }), null);
  assert.ok(pbxOf({ pbx: { kind: 'moizvonki', domain: 'namuna.moizvonki.ru', login: 'a@b.uz', key: 'k' } }).dial);
});
