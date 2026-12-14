// The AI adviser of the kindergarten's head: Gemini answers questions about the kindergarten's own numbers (the facts text
// the program gathers — totals only, no names), in writing or by voice. One question = one request; a spoken answer is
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
- В сводке нет имён детей, родителей и сотрудников — и ты их не знаешь; списки по именам смотрят в самой программе.
- Медицинских, юридических и налоговых заключений не давай — советуй обратиться к специалисту.
- ${voice ? 'Это разговор ГОЛОСОМ: ответ прозвучит вслух. Говори коротко — три–пять предложений, без списков, без звёздочек, скобок и значков; числа произноси так, как их говорят вслух.' : 'Это переписка: отвечай коротко — до восьми строк; можно короткий список через «—». Числа пиши цифрами (19 детей, 57%, 4,1 млн сум), даже если раньше в разговоре они звучали словами. Без разметки Markdown, без звёздочек и решёток.'}
- Заканчивай одной ободряющей или направляющей фразой либо коротким вопросом, что разобрать дальше — но не каждый раз одинаково.

Ответ верни как JSON: {"heard": "<если пришло голосовое сообщение — дословно, что сказал руководитель; иначе пустая строка>", "answer": "<твой ответ>"}.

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
    generationConfig: { temperature: 0.6, maxOutputTokens: 3000, responseMimeType: 'application/json', ...(thinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) },
  }), 90_000);
  let r = await ask(true);
  if (!r.ok && r.status === 400 && /thinking/i.test(r.error)) r = await ask(false);
  if (!r.ok) return r;
  const text = (r.data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim(), u = r.data.usageMetadata ?? {};
  let j = null;
  try { j = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch {}
  const answer = String(j?.answer ?? (j ? '' : text)).trim();
  if (!answer) return { ok: false, status: 502, error: 'Советник не ответил — повторите вопрос' };
  return { ok: true, answer: answer.slice(0, 6000), heard: String(j?.heard ?? '').trim().slice(0, 1000), tin: Number(u.promptTokenCount ?? 0), tout: Number(u.candidatesTokenCount ?? 0) + Number(u.thoughtsTokenCount ?? 0) };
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
