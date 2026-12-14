// Gemini hears the recording (the voice itself, with who speaks), Claude grades the talk and takes the facts out of it.
import https from 'node:https';
import Anthropic from '@anthropic-ai/sdk';

const scrub = (text, key) => (key ? String(text).split(key).join('***') : String(text));
/** A failure that is not the call's fault (no money, limit, overload): the work waits and the call is tried again later. */
export const waitable = (r) => !r.ok && (r.status === 402 || r.status === 429 || r.status === 503 || r.status === 529 || r.status === 0);

// ───── Gemini ─────
const VOICE = 'OHANG:';
export const MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', amr: 'audio/amr' };

export function geminiPost(key, model, body, timeoutMs) {
  return new Promise((resolve) => {
    // node's own https: a long recording may be heard for many minutes, and fetch gives up after five without an answer
    const req = https.request({ hostname: 'generativelanguage.googleapis.com', path: `/v1beta/models/${encodeURIComponent(model)}:generateContent`, method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, (res) => {
      const parts = [];
      res.on('data', (d) => parts.push(d));
      res.on('end', () => {
        clearTimeout(timer);
        const status = res.statusCode ?? 0, text = Buffer.concat(parts).toString('utf8');
        let j = null;
        try { j = JSON.parse(text); } catch {}
        if (status >= 200 && status < 300 && j) return resolve({ ok: true, data: j });
        const m = j?.error?.message ?? '';
        const why = status === 400 && /API key/i.test(m) ? 'ключ Gemini неверный' : status === 401 || status === 403 ? 'ключ Gemini неверный или отозван'
          : status === 402 ? 'на счёте Gemini нет средств' : status === 429 ? (/free_tier|billing|plan/i.test(m) ? 'лимит бесплатного тарифа Google исчерпан' : 'слишком много запросов к Gemini')
          : status === 503 ? 'модель Gemini перегружена' : scrub(`ошибка Gemini ${status}${m ? ' — ' + m : ''}`, key).slice(0, 220);
        resolve({ ok: false, status, error: why });
      });
    });
    const timer = setTimeout(() => req.destroy(new Error('timeout')), timeoutMs);
    req.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, status: 0, error: scrub(e.message === 'timeout' ? 'Gemini не ответил вовремя' : 'нет связи с Gemini — ' + e.message, key) }); });
    req.end(body);
  });
}

/** The talk word for word, each line «Operator:» / «Mijoz:», and a note on how the two sounded. */
export async function gemHear(key, model, audio, mime, lang, garden) {
  const prompt = `Bu — «${garden}» xususiy bolalar bog'chasi xodimi (administrator) bilan ota-ona (mijoz) o'rtasidagi telefon suhbati yozuvi (o'zbek va rus tillari aralash bo'lishi mumkin).

1) Suhbatni so'zma-so'z yozib ber: har bir replika yangi qatorda, boshida «Operator:» (bog'cha xodimi) yoki «Mijoz:». Hech narsa qo'shma va tarjima qilma; eshitilmagan joyni [eshitilmadi] deb belgila. Suhbat bo'lmasa (jimjitlik, avtojavob) — hech narsa yozma.
2) Oxirida alohida qatorda «${VOICE}» deb yoz va undan keyin 2–3 gap (${lang === 'ru' ? 'на русском языке' : "o'zbek tilida, lotin yozuvida"}): xodim va mijoz qanday ohangda gapirdi — ovoziga qarab (xotirjam, shoshgan, asabiy, qo'pol, samimiy va h.k.), suhbat davomida ohang o'zgardimi.`;
  const ask = (thinking) => geminiPost(key, model, JSON.stringify({
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data: audio.toString('base64') } }, { text: prompt }] }],
    generationConfig: { temperature: 0, ...(thinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) },
  }), 900_000);
  let r = await ask(true);
  if (!r.ok && r.status === 400 && /thinking/i.test(r.error)) r = await ask(false);
  if (!r.ok) return r;
  const all = (r.data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
  const at = all.lastIndexOf(VOICE), u = r.data.usageMetadata ?? {};
  return { ok: true, text: (at >= 0 ? all.slice(0, at) : all).trim(), voice: at >= 0 ? all.slice(at + VOICE.length).trim().slice(0, 900) : '',
    tin: Number(u.promptTokenCount ?? 0), tout: Number(u.candidatesTokenCount ?? 0) + Number(u.thoughtsTokenCount ?? 0) };
}
export async function gemCheck(key) {
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=300', { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) return { ok: false, error: r.status === 400 || r.status === 403 ? 'ключ Gemini не принят' : 'Gemini: HTTP ' + r.status };
    const j = await r.json();
    return { ok: true, models: (j.models ?? []).map((m) => String(m.name).replace('models/', '')).filter((m) => /^gemini-[\d.]+-flash$/.test(m)).sort().reverse() };
  } catch (e) { return { ok: false, error: 'нет связи с Gemini' }; }
}

// ───── Claude ─────
export const GRADE_MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'];
function claudeFailure(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'ключ Claude не принят';
  if (e instanceof Anthropic.PermissionDeniedError) return 'у ключа Claude нет доступа к этой модели';
  if (e instanceof Anthropic.NotFoundError) return 'модель Claude не найдена';
  if (e instanceof Anthropic.RateLimitError) return 'слишком много запросов к Claude или на счёте нет средств';
  if (e instanceof Anthropic.APIConnectionTimeoutError) return 'Claude не ответил вовремя';
  if (e instanceof Anthropic.APIConnectionError) return 'нет связи с Claude';
  if (e instanceof Anthropic.APIError) return e.status && e.status >= 500 ? 'сервер Claude перегружен' : `Claude не принял запрос (${e.status ?? '?'}) — ${String(e.message).slice(0, 160)}`;
  return 'Claude: ' + String(e?.message ?? e).slice(0, 160);
}
/** A JSON answer of a Claude model. The long system part (rules + the kindergarten's facts) is the same for every call and is cached. */
export async function claudeJson(key, model, system, user) {
  const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 120_000 });
  try {
    const r = await client.messages.create({
      model, max_tokens: 16000,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      output_config: { effort: 'low' }, // sorting one talk by a fixed list needs little thinking
      messages: [{ role: 'user', content: user }],
    });
    if (r.stop_reason === 'refusal') return { ok: false, status: 200, error: 'Claude отказался разбирать этот разговор' };
    if (r.stop_reason === 'max_tokens') return { ok: false, status: 200, error: 'ответ Claude не поместился в отведённую длину' };
    const text = r.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    const from = text.indexOf('{'), to = text.lastIndexOf('}');
    if (from < 0 || to <= from) return { ok: false, status: 200, error: 'Claude ответил не в формате JSON' };
    let json;
    try { json = JSON.parse(text.slice(from, to + 1)); } catch { return { ok: false, status: 200, error: 'Claude ответил не в формате JSON' }; }
    const u = r.usage;
    return { ok: true, json, tin: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), tout: u.output_tokens };
  } catch (e) {
    return { ok: false, status: e instanceof Anthropic.APIError ? Number(e.status ?? 0) : 0, error: claudeFailure(e) };
  }
}
export async function claudeCheck(key) {
  try { await new Anthropic({ apiKey: key, maxRetries: 0, timeout: 20_000 }).models.list({ limit: 1 }); return { ok: true }; }
  catch (e) { return { ok: false, error: claudeFailure(e) }; }
}

// ───── what the grader is asked and how its answer is read ─────
export const CRITERIA = [
  ['greeting', 'Приветствие', 'поздоровался, назвал сад и себя'],
  ['needs', 'Выяснение потребности', 'узнал возраст ребёнка, когда хотят начать, что важно семье'],
  ['info', 'Информация', 'точно и понятно рассказал: цена, режим, питание, группы, условия'],
  ['offer', 'Приглашение', 'предложил следующий шаг: экскурсию или пробный день на конкретный день'],
  ['objections', 'Работа с сомнениями', 'ответил на возражения (дорого, далеко, подумаем), не сдался сразу'],
  ['contact', 'Договорённость', 'узнал имя, договорился о конкретном следующем шаге и сроке'],
  ['tone', 'Тон и речь', 'вежливо, доброжелательно, без спешки и грубости'],
];
export const TYPES = { new: 'Новая семья', parent: 'Родитель воспитанника', callback: 'Перезвон по заявке', staff: 'Сотрудник / соискатель', other: 'Поставщик, реклама, прочее', no_talk: 'Нет разговора' };
export const RESULTS = { visit: 'Договорились о визите', enroll: 'Решили оформляться', op_callback: 'Мы перезвоним', pt_callback: 'Подумают, перезвонят сами', refused: 'Отказ', info: 'Вопрос решён', none: 'Без результата' };
export const OBJECTIONS = { price: 'Дорого', far: 'Далеко', schedule: 'Не подходит режим', age: 'Не подходит возраст', noplace: 'Нет мест', other_kg: 'Выбрали другой сад', think: 'Подумают', family: 'Посоветуются с семьёй' };
export const SOURCES = { instagram: 'Instagram', telegram: 'Telegram', friends: 'Рекомендация', passby: 'Проходили мимо', site: 'Сайт', ads: 'Реклама', repeat: 'Уже наш клиент' };
export const TOPICS = { price: 'Цена', schedule: 'Режим работы', food: 'Питание', groups: 'Группы и возраст', program: 'Занятия и программа', language: 'Язык обучения', location: 'Адрес', teachers: 'Воспитатели', safety: 'Безопасность и камеры', health: 'Медсестра и здоровье', discount: 'Скидки', docs: 'Документы', payment: 'Оплата и долг', attendance: 'Посещение и пропуски', trial: 'Пробный день', transport: 'Транспорт' };
const list = (o) => Object.entries(o).map(([k, v]) => `${k} — ${v}`).join('; ');

export function graderSystem(lang, ref) {
  return `Ты — руководитель частного детского сада «${ref.name}» (Ташкент). Тебе дают расшифровку телефонного разговора сотрудника
сада (администратора) с родителем. Каждая реплика начинается с «Operator:» (сотрудник) или «Mijoz:» (звонящий); роли местами
могут быть перепутаны, возможны ошибки распознавания. Язык разговора — узбекский, русский или смесь.

Задача: оценить работу СОТРУДНИКА и достать из разговора факты для CRM. Цель сотрудника с новой семьёй — понять, что нужно,
верно рассказать о саде и пригласить на экскурсию или пробный день; с родителем воспитанника — решить его вопрос.

Критерии (каждый от 0 до 10; null — если критерий к разговору не относится, например родитель воспитанника спросил о долге):
${CRITERIA.map(([k, n, what]) => `- ${k}: ${n} — ${what}`).join('\n')}

Ответь ТОЛЬКО JSON-объектом:
{
  "summary": "2–3 предложения: кто звонил, что хотел, чем закончилось",
  "criteria": {"greeting": {"score": 0-10 | null, "comment": "коротко почему"}, ... все ${CRITERIA.length} ключей},
  "mistakes": [{"quote": "точные слова сотрудника", "why": "что не так", "better": "как надо было сказать"}],
  "good": ["что сотрудник сделал хорошо"],
  "next_step": "о чём договорились и к какому сроку; пусто, если ни о чём",
  "mood": "positive" | "neutral" | "negative",
  "audio": "good" | "poor",
  "type": один ключ: ${list(TYPES)},
  "result": один ключ: ${list(RESULTS)},
  "objection": главное сомнение семьи, если не договорились, ключ или "": ${list(OBJECTIONS)},
  "source": откуда узнали о саде, если прозвучало, ключ или "": ${list(SOURCES)},
  "topics": [ключи тем, о которых спрашивал звонящий: ${list(TOPICS)}],
  "missing": [{"name": "чего у сада нет, по-русски, коротко и одинаково для одинаковых просьб (например «Ясли до 2 лет», «Транспорт», «Круглосуточная группа»)", "quote": "слова сотрудника"}],
  "complaint": null | {"level": "heavy" | "light", "about": "на что жалуется родитель, коротко", "quote": "его слова"},
  "facts": {"parent": "имя родителя, если прозвучало", "child": "имя ребёнка", "age": "возраст ребёнка как сказано, например «3 года»", "start": "когда хотят начать ходить"},
  "visit": null | {"date": "YYYY-MM-DD", "time": "HH:MM" или ""},
  "followup": null | {"who": "op" | "pt", "date": "YYYY-MM-DD", "time": "HH:MM" или "", "note": "зачем, коротко"}
}

Правила:
- Саму расшифровку не повторяй. Не придумывай того, чего в разговоре нет. Ошибки — только реальные, с цитатой.
- Если дана заметка «Как звучал разговор» (её написал тот, кто слышал голос) — учитывай её в критерии tone и в "mood".
- Разговора по существу нет (автоответчик, тишина, ошиблись номером) — type "no_talk", result "none", критерии null.
- "visit" — только если семья назвала день, когда придёт на экскурсию или пробный день, и сотрудник не отказал. Дату считай
  от даты звонка. День не назван («на днях зайдём») — null.
- "followup" — сотрудник обещал перезвонить (who "op") или родитель сказал, что перезвонит сам (who "pt"); срок не назван —
  следующий рабочий день. Есть visit — followup null.
- "complaint" — жалоба родителя НА САД. heavy: грубость или халатность персонала, травма или болезнь ребёнка по вине сада,
  обман с деньгами, требует вернуть деньги, грозит жалобой или соцсетями. light: мелкое недовольство. Нет жалобы — null.
- "missing" — только то, о чём звонящий просил, а СОТРУДНИК СКАЗАЛ, что этого в саду нет. Ничего такого не было — [].
- "audio" — "poor", если расшифровка местами бессвязна и смысл приходилось угадывать.
- Тексты (summary, comment, why, better, good, next_step, about, note) пиши ${lang === 'ru' ? 'на русском языке' : "o'zbek tilida, lotin yozuvida"}. Цитаты — как сказано. "missing.name" — всегда по-русски, кириллицей (например «Транспорт», не «Transport»), даже когда остальной текст на узбекском.

Сведения о саде:
${ref.text}`;
}

const str = (v, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const key = (v, o) => (typeof v === 'string' && Object.hasOwn(o, v) ? v : '');
const day = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) ? v : '');
const time = (v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '');
const arr = (v) => (Array.isArray(v) ? v : []);

/** The model's answer made safe: known keys only, clamped scores; the call's score is the mean of the criteria × 10. */
export function parseReview(j) {
  const c = j?.criteria && typeof j.criteria === 'object' ? j.criteria : {};
  const criteria = CRITERIA.map(([k, name]) => {
    const n = c[k]?.score;
    return { key: k, name, score: typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(10, Math.round(n))) : null, comment: str(c[k]?.comment, 300) };
  });
  const scored = criteria.filter((x) => x.score !== null);
  const type = key(j?.type, TYPES) || 'other';
  const visit = j?.visit && day(j.visit.date) ? { date: j.visit.date, time: time(j.visit.time) } : null;
  const f = j?.followup, followup = !visit && f && day(f.date) ? { who: f.who === 'pt' ? 'pt' : 'op', date: f.date, time: time(f.time), note: str(f.note, 200) } : null;
  const level = j?.complaint?.level;
  return {
    summary: str(j?.summary, 700), criteria,
    score: type === 'no_talk' || !scored.length ? null : Math.round((scored.reduce((a, x) => a + x.score, 0) / scored.length) * 10),
    mistakes: arr(j?.mistakes).slice(0, 12).map((m) => ({ quote: str(m?.quote, 300), why: str(m?.why, 300), better: str(m?.better, 300) })).filter((m) => m.why),
    good: arr(j?.good).slice(0, 8).map((g) => str(g, 300)).filter(Boolean),
    next: str(j?.next_step, 300), mood: ['positive', 'negative'].includes(j?.mood) ? j.mood : 'neutral', audio: j?.audio === 'poor' ? 'poor' : 'good',
    type, result: key(j?.result, RESULTS) || 'none', objection: key(j?.objection, OBJECTIONS), source: key(j?.source, SOURCES),
    topics: [...new Set(arr(j?.topics).map((t) => key(t, TOPICS)).filter(Boolean))],
    missing: arr(j?.missing).slice(0, 8).map((m) => ({ name: str(m?.name, 80), quote: str(m?.quote, 300) })).filter((m) => m.name),
    complaint: level === 'heavy' || level === 'light' ? { level, about: str(j.complaint.about, 300), quote: str(j.complaint.quote, 300) } : null,
    facts: { parent: str(j?.facts?.parent, 80), child: str(j?.facts?.child, 80), age: str(j?.facts?.age, 20), start: str(j?.facts?.start, 60) },
    visit, followup,
  };
}

/** List prices, $ for a million tokens in / out — for the estimate of the spend only. */
const PRICES = [[/^claude-haiku-5/, 0.1, 0.5], [/^claude-sonnet-5/, 2, 10], [/^claude-opus-5/, 4, 20], [/^gemini-[\d.]+-flash-lite/, 0.25, 1.25], [/^gemini-[\d.]+-flash/, 0.75, 3.75]];
export function tokensCost(model, tin, tout) { const p = PRICES.find(([re]) => re.test(model)); return p ? (tin * p[1] + tout * p[2]) / 1e6 : 0; }
