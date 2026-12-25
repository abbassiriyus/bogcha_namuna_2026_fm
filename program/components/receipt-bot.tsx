'use client';
// «Чеки через Telegram» on «Расходы и касса». The bot lives in the calls service (calls/tgbot.mjs): the owner gives it the token
// from @BotFather once; every employee who may write expenses links his own Telegram with a one-time code. A photo of a receipt
// sent to the bot becomes, after «✅» in Telegram, a cash expense on the receipt's date and the warehouse receipts of its lines.
import {useEffect, useState, type FormEvent} from 'react';
import {ExternalLink, Receipt} from 'lucide-react';
import {useInterface} from '../lib/language';

type Status = {on: boolean; username: string; error: string; tokenSet: boolean; ai: boolean; admin: boolean; linked: {tg: string; at: string}[]};
type Code = {code: string; link: string; minutes: number};

async function call(path: string, body?: unknown) {
  let r: Response;
  try { r = await fetch('/api/calls/' + path, body === undefined ? {cache: 'no-store'} : {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}); }
  catch { throw new Error('Нет связи с сервером'); }
  const data = await r.json().catch(() => ({})) as any;
  if (!r.ok) throw new Error(data.error || 'Ошибка ' + r.status);
  return data;
}

export function ReceiptBot() {
  const {tr} = useInterface();
  const [st, setSt] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [code, setCode] = useState<Code | null>(null);
  const [token, setToken] = useState('');
  const [changing, setChanging] = useState(false);
  const [working, setWorking] = useState(false);
  useEffect(() => { call('receipts').then(setSt, e => setError((e as Error).message)); }, []);
  async function run(job: () => Promise<void>) {
    setWorking(true); setError('');
    try { await job(); } catch (e) { setError((e as Error).message); } finally { setWorking(false); }
  }
  const saveToken = (e: FormEvent) => { e.preventDefault(); void run(async () => { setSt(await call('receipts/token', {token})); setToken(''); setChanging(false); }); };
  const link = () => run(async () => setCode(await call('receipts/link', {})));
  const unlink = () => run(async () => { setSt(await call('receipts/unlink', {})); setCode(null); });
  if (!st && !error) return null;
  const tokenForm = <form className="receiptbot-token" onSubmit={saveToken}>
    <label>{tr('Токен бота от @BotFather')}<input value={token} onChange={e => setToken(e.target.value)} placeholder="123456789:AA…" autoComplete="off" spellCheck={false} required/></label>
    <button className="primary" disabled={working}>{tr('Подключить бота')}</button>
  </form>;
  return <section className="panel spaceabove receiptbot">
    <div className="panelhead"><h3><Receipt size={18}/> {tr('Чеки через Telegram')}</h3>{st?.on && <a href={'https://t.me/' + st.username} target="_blank" rel="noreferrer">@{st.username}</a>}</div>
    <p className="muted">{tr('Сфотографируйте чек и отправьте боту: он прочитает дату, товары и сумму и покажет, что запишет — расход на дату чека и приход товаров на склад. Записывает только после вашего «✅ Kiritish».')}</p>
    {st && !st.tokenSet && (st.admin ? tokenForm : <p>{tr('Бот ещё не подключён: его подключает владелец сада.')}</p>)}
    {st?.tokenSet && !st.on && <p className="debttext">{tr('Бот не отвечает')}{st.error ? ': ' + st.error : ''}</p>}
    {st?.tokenSet && !st.ai && <p className="debttext">{tr('Нет ключа Gemini: «Аудио-аналитика» → «Настройки».')}</p>}
    {st?.on && <div className="actions">
      {st.linked.length > 0 && <span className="badge green">{tr('Ваш Telegram подключён')}{st.linked.map(l => l.tg).filter(Boolean).length ? ': ' + st.linked.map(l => l.tg).filter(Boolean).join(', ') : ''}</span>}
      <button className={st.linked.length ? '' : 'primary'} disabled={working} onClick={link}>{tr(st.linked.length ? 'Подключить ещё один Telegram' : 'Подключить мой Telegram')}</button>
      {st.linked.length > 0 && <button className="textbtn" disabled={working} onClick={unlink}>{tr('Отключить мой Telegram')}</button>}
    </div>}
    {code && <div className="receiptbot-code">
      <span>{tr('Откройте бота по кнопке или отправьте ему этот код')}:</span>
      <strong>{code.code}</strong>
      <a className="button primary" href={code.link} target="_blank" rel="noreferrer"><ExternalLink size={15}/>{tr('Открыть бота')}</a>
      <small className="muted">{tr('Код действует')} {code.minutes} {tr('мин.')}</small>
    </div>}
    {st?.admin && st.tokenSet && (changing ? tokenForm : <button className="textbtn" type="button" onClick={() => setChanging(true)}>{tr('Сменить токен бота')}</button>)}
    {error && <p className="debttext">{tr(error)}</p>}
  </section>;
}
