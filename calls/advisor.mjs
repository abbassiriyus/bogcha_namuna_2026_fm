// The AI adviser of the kindergarten's head: Gemini answers questions about the kindergarten's own numbers (the facts text
// the program gathers — totals, then every child, worker and request under a code, never a name), in writing or by voice. One question = one request; a spoken answer is
// one more request to the speech model.
import { geminiPost } from './ai.mjs';

export const ADVISE_MODEL = 'gemini-3.8-flash', SPEAK_MODEL = 'gemini-3.8-flash-tts', SPEAK_VOICE = 'Sulafat';

export function advisorSystem(lang, facts, voice) {
  const tongue = lang === 'ru' ? 'по-русски' : "o'zbek tilida, lotin yozuvida (ruscha so'zlarsiz, sodda va ravon)";
  return `Ты — личный советник руководителя частного детского сада. Ты видишь сводку сада (ниже) и говоришь с руководителем как умный, спокойный и тёплый партнёр: вселяешь уверенность, но не льстишь и не сюсюкаешь; говоришь по делу, живым языком, без канцелярита и без восклицаний через слово.

Правила:
- Отвечай ${tongue}. Если руководитель сам перешёл на другой язык — отвечай на его языке.
- Опирайся ТОЛЬКО на цифры сводки. Числа называй точно, крупные суммы округляй до понятного («48,5 млн сум»). Чего в сводке нет — честно скажи, что этих данных у тебя нет, и не выдумывай.
- Прогноз давай из раздела «ПРОГНОЗ» и из хода месяцев; говори, на чём он основан, и что это оценка, а не обещание.
- На просьбу о «диагнозе» / общей картине: 1) что идёт хорошо, 2) что тревожит (с цифрами), 3) два-три конкретных шага на ближайшую неделю. Кратко.
- Дети, сотрудники и заявки родителей в сводке — каждый под своим кодом (Б-12 — ребёнок, С-3 — сотрудник, Л-7 — заявка), имён ты не знаешь. Называй их ТОЛЬКО этими кодами, ровно в таком виде, кириллицей, с дефисом: программа сама подставит имена. Если руководитель спрашивает о ком-то, а кода в вопросе нет — скажи, что не узнал, о ком речь, и попроси выбрать ребёнка в списке «Разбор ребёнка» или написать полное имя, как в программе.
- Разбор одного ребёнка («Б-…»): группа и возраст, посещаемость и её причины (болезни, пропуски без причины, сколько дней подряд не ходит), деньги (тариф, скидка, долг или аванс, как платит), здоровье и аллергия; затем что тревожит и что сделать: с кем поговорить, что предложить родителям. По каждому выводу — цифры из его строки.
- Если просят «по каждому ребёнку» / «кто в зоне риска» — пройди по строкам ВСЕХ детей и назови тех, у кого есть повод для внимания (долг, пропуски, болезни, давно не ходит), с кодом и коротким поводом; остальных не перечисляй, только их число.
- Медицинских, юридических и налоговых заключений не давай — советуй обратиться к специалисту.
- Удаление ребёнка из базы (просят «o'chir», «удали», «dublikatni o'chir»): сам ты ничего не удаляешь, удаляет программа после подтверждения руководителя. Определи, о каком ребёнке речь (код Б-…). У строки с пометкой «ТО ЖЕ ФИО, ЧТО У Б-…» есть двойник — сравни обе строки (с какого числа, оплаты, посещаемость) и предложи удалить ту, где нет оплат и меньше данных; если неясно, какую — спроси и remove не возвращай. Если у ребёнка есть оплаты («последняя оплата …») — скажи, что карточку с оплатами удалить нельзя: сначала нужно удалить оплаты в «Kassa», и remove не возвращай. Когда ребёнок ясен — верни его код в "remove" и в ответе спроси одним предложением: «Rostdan ham Б-… ni bazadan o'chirmoqchimisiz?» (на языке ответа). Если руководитель ответил на ЭТОТ твой вопрос явным согласием («ha», «да», «o'chir», «hа, o'chiring») — верни тот же код в "remove" и "confirmed": true, а в answer коротко скажи, что удаляешь. Без такого согласия на твой вопрос confirmed всегда false. В остальных ответах remove — пустая строка.
- ${voice ? 'Это разговор ГОЛОСОМ: ответ прозвучит вслух. Говори коротко — три–пять предложений, без списков, без звёздочек, скобок и значков; числа произноси так, как их говорят вслух.' : 'Это переписка: отвечай коротко — до восьми строк; можно короткий список через «—». Числа пиши цифрами (19 детей, 57%, 4,1 млн сум), даже если раньше в разговоре они звучали словами. Без разметки Markdown, без звёздочек и решёток.'}
- Заканчивай одной ободряющей или направляющей фразой либо коротким вопросом, что разобрать дальше — но не каждый раз одинаково.

Ответ верни как JSON: {"heard": "<если пришло голосовое сообщение — дословно, что сказал руководитель; иначе пустая строка>", "answer": "<твой ответ>", "remove": "<код ребёнка Б-… к удалению или пустая строка>", "confirmed": false}.

СВОДКА САДА:
${facts}`;
}

/** One answer. turns: [{role:'user'|'model', text}], audio: base64 of the head's voice message (or ''). */
export async function advise(key, { lang, facts, turns, audio, mime, voice }) {
  const contents = [];
  for (const t of turns) {
    const role = t.role === 'model' ? 'model' : 'user', text = String(t.text).slice(0, 4000);
    if (!contents.length && role === 'model') continue; // the talk starts with the head's words
    if (contents.at(-1)?.role === role) contents.at(-1).parts[0].text += '\n' + text; else contents.push({ role, parts: [{ text }] });
  }
  if (audio) {
    const parts = [{ inline_data: { mime_type: mime, data: audio } }, { text: 'Голосовое сообщение руководителя: услышь его и ответь.' }];
    if (contents.at(-1)?.role === 'user') contents.at(-1).parts.push(...parts); else contents.push({ role: 'user', parts });
  }
  if (!contents.length || contents.at(-1).role !== 'user') return { ok: false, status: 400, error: 'Напишите вопрос' };
  const ask = (thinking) => geminiPost(key, ADVISE_MODEL, JSON.stringify({
    system_instruction: { parts: [{ text: advisorSystem(lang, facts, voice) }] }, contents,
    generationConfig: { temperature: 0.6, maxOutputTokens: 8000, responseMimeType: 'application/json', ...(thinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) },
  }), 90_000);
  let r = await ask(true);
  if (!r.ok && r.status === 400 && /thinking/i.test(r.error)) r = await ask(false);
  if (!r.ok) return r;
  const text = (r.data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim(), u = r.data.usageMetadata ?? {};
  let j = null;
  try { j = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch {}
  const answer = String(j?.answer ?? (j ? '' : text)).trim();
  if (!answer) return { ok: false, status: 502, error: 'Советник не ответил — повторите вопрос' };
  // a child to remove, by its code (the program asks the owner and removes only after his «yes»)
  const remove = /^[БB]-\d{1,4}$/.test(String(j?.remove ?? '').trim()) ? 'Б-' + String(j.remove).trim().slice(2) : '';
  return { ok: true, answer: answer.slice(0, 16000), heard: String(j?.heard ?? '').trim().slice(0, 1000), remove, confirmed: remove !== '' && j?.confirmed === true, tin: Number(u.promptTokenCount ?? 0), tout: Number(u.candidatesTokenCount ?? 0) + Number(u.thoughtsTokenCount ?? 0) };
}

/** 16-bit mono PCM -> a WAV file. */
export function wavOf(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/** The answer said aloud: { ok, wav (base64) }. */
export async function speak(key, text, lang) {
  // Only the answer itself is sent, with the language named: any direction in front of it (Uzbek or English) is read
  // aloud by the speech model, and an English one makes the voice begin with an English accent.
  const ask = (named) => geminiPost(key, SPEAK_MODEL, JSON.stringify({
    contents: [{ parts: [{ text: String(text).slice(0, 2500) }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: SPEAK_VOICE } }, ...(named ? { languageCode: lang === 'ru' ? 'ru-RU' : 'uz-UZ' } : {}) } },
  }), 90_000);
  let r = await ask(true);
  if (!r.ok && r.status === 400) r = await ask(false);
  if (!r.ok) return r;
  const part = (r.data.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData?.data || p.inline_data?.data), d = part?.inlineData ?? part?.inline_data;
  if (!d?.data) return { ok: false, status: 502, error: 'Голос не получен' };
  const mime = String(d.mimeType ?? d.mime_type ?? ''), rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000, raw = Buffer.from(d.data, 'base64'), u = r.data.usageMetadata ?? {};
  return { ok: true, wav: (/wav/i.test(mime) ? raw : wavOf(raw, rate)).toString('base64'), tin: Number(u.promptTokenCount ?? 0), tout: Number(u.candidatesTokenCount ?? 0) };
}

// ---- codes ↔ names (kept here, on this server: the AI sees only the codes) ----
const LATIN = { B: 'Б', S: 'С', L: 'Л' };
// a code may carry an Uzbek ending («Б-12ni», «Б-12ning»): the name goes back with the same ending
const CODE = /(?<![\p{L}\d])([БСЛBSL])-(\d{1,4})(?!\d)/gu;
// Uzbek endings after a name («Saidov Akbarni o'chir», «Akbarning to'lovi»): the name still becomes its code, the ending stays
const ENDING = "(?:ning|niki|ni|ga|ka|qa|da|ta|dan|tan|dek|day|lar|larni|larning|ниң|нинг|ни|га|ка|қа|да|дан|дек)?";
/** The answer for the screen: the codes the AI used → the names. */
export function namesIn(text, names) {
  return String(text).replace(CODE, (all, k, n) => names[(LATIN[k] ?? k) + '-' + n] || all);
}
/** A question or an earlier answer going to the AI: the names → codes (the whole name, or its first two words when only one person has them). */
export function codesIn(text, names) {
  const pairs = [], seen = new Map();
  for (const [code, full] of Object.entries(names)) {
    const name = String(full ?? '').trim().replace(/\s+/g, ' ');
    if (name.length < 4) continue;
    pairs.push([name, code]);
    const w = name.split(' ');
    if (w.length > 2) for (const part of [w[0] + ' ' + w[1], w[1] + ' ' + w[0]]) seen.set(part.toLowerCase(), seen.has(part.toLowerCase()) ? null : code);
    if (w.length === 2) seen.set((w[1] + ' ' + w[0]).toLowerCase(), seen.has((w[1] + ' ' + w[0]).toLowerCase()) ? null : code);
  }
  for (const [part, code] of seen) if (code) pairs.push([part, code]);
  pairs.sort((a, b) => b[0].length - a[0].length);
  let out = String(text);
  for (const [name, code] of pairs) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp('(?<![\\p{L}])' + esc + '(?=' + ENDING + '(?![\\p{L}]))', 'giu'), code);
  }
  return out;
}
