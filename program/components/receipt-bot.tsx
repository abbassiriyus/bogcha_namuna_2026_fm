'use client';
// «Чеки через Telegram». The bot lives in the calls service (calls/tgbot.mjs): the owner gives it the token from @BotFather
// once; whoever may write cash, expenses or a warehouse links his own Telegram with a one-time code and sends photos of receipts.
// Each photo lands here as «ожидает подтверждения» with what the AI read; the owner or anyone who may write expenses checks it,
// corrects the date / kind / total if needed and confirms — then the cash expense and the warehouse receipts are written.
import {useEffect, useState, type FormEvent} from 'react';
import {Check, ExternalLink, PenLine, Plus, Receipt, RefreshCw, Trash2, X} from 'lucide-react';
import {useInterface} from '../lib/language';
import {groupDigits, moneyValue, regroup} from '../lib/money-input';
import type {Row} from '../lib/model';
import {movementOf, unitChoices} from '../lib/units';

type Status = {on: boolean; username: string; error: string; tokenSet: boolean; ai: boolean; admin: boolean; confirm: boolean; waiting: number; linked: {tg: string; at: string}[]};
type Code = {code: string; link: string; minutes: number};
type Line = {name: string; amount?: string; sum: number; isNew?: boolean; why?: string; productId?: string; qty?: number; entered?: {qty: number; key: string; factor: number}};
type Plan = {date: string; total: number; category: string; shop: string; stock: Line[]; onlyExpense: Line[]; newOnes: string[]; warnings: string[]; canNew: boolean};
type Item = {id: string; at: string; sender: string; status: string; error: string; dup: string; twin: string; photos: number; where: string; decidedBy: string; decidedAt: string; note: string; plan: Plan | null};
type List = {categories: string[]; today: string; products: Row[]; receipts: Item[]};
// a line of the hand editor: a warehouse product with an amount in a chosen unit, or a name only (expense only)
type Draft = {productId: string; name: string; amount: string; unit: string; sum: string};
const draftOf = (l: Line): Draft => l.productId && l.qty
  ? {productId: l.productId, name: l.name, amount: String(l.entered ? l.entered.qty : l.qty), unit: l.entered?.key ?? 'base', sum: groupDigits(l.sum)}
  : {productId: '', name: l.name, amount: '', unit: 'base', sum: groupDigits(l.sum)};

async function call(path: string, body?: unknown) {
  let r: Response;
  try { r = await fetch('/api/calls/' + path, body === undefined ? {cache: 'no-store'} : {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}); }
  catch { throw new Error('Нет связи с сервером'); }
  const data = await r.json().catch(() => ({})) as any;
  if (!r.ok) throw new Error(data.error || 'Ошибка ' + r.status);
  return data;
}
const statusText: Record<string, string> = {wait: 'Ожидает подтверждения', done: 'Подтверждён', rejected: 'Отклонён', cancel: 'Отменён отправителем'};

export function ReceiptBot({list = false}: {list?: boolean}) {
  const {tr, money} = useInterface();
  const [st, setSt] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [code, setCode] = useState<Code | null>(null);
  const [token, setToken] = useState('');
  const [changing, setChanging] = useState(false);
  const [working, setWorking] = useState(false);
  const [items, setItems] = useState<List | null>(null);
  const [all, setAll] = useState(false);
  const [denied, setDenied] = useState(false);
  async function load(showAll = all) {
    try {
      const s = await call('receipts') as Status; setSt(s);
      if (list && s.confirm) setItems(await call('receipts/list' + (showAll ? '?all=1' : '')));
    } catch (e) { if ((e as Error).message === 'Недостаточно прав для этого действия') setDenied(true); else setError((e as Error).message); }
  }
  useEffect(() => { void load(); const t = setInterval(() => { if (!document.hidden) void load(); }, 60_000); return () => clearInterval(t); }, [all]);
  async function run(job: () => Promise<void>) {
    setWorking(true); setError('');
    try { await job(); } catch (e) { setError((e as Error).message); } finally { setWorking(false); }
  }
  const saveToken = (e: FormEvent) => { e.preventDefault(); void run(async () => { setSt(await call('receipts/token', {token})); setToken(''); setChanging(false); }); };
  const link = () => run(async () => setCode(await call('receipts/link', {})));
  const unlink = () => run(async () => { setSt(await call('receipts/unlink', {})); setCode(null); });
  const decide = (path: string, body: unknown) => run(async () => { await call(path, body); await load(); });
  if (denied || (!st && !error)) return null;
  const tokenForm = <form className="receiptbot-token" onSubmit={saveToken}>
    <label>{tr('Токен бота от @BotFather')}<input value={token} onChange={e => setToken(e.target.value)} placeholder="123456789:AA…" autoComplete="off" spellCheck={false} required/></label>
    <button className="primary" disabled={working}>{tr('Подключить бота')}</button>
  </form>;
  const shown = items?.receipts ?? [];
  return <section className="panel spaceabove receiptbot">
    <div className="panelhead"><h3><Receipt size={18}/> {tr('Чеки через Telegram')}{st?.confirm && st.waiting > 0 && <span className="badge orange">{tr('Ожидают')}: {st.waiting}</span>}</h3>{st?.on && <a href={'https://t.me/' + st.username} target="_blank" rel="noreferrer">@{st.username}</a>}</div>
    <p className="muted">{tr('Сфотографируйте чек и отправьте боту: чек с тем, что прочитал AI, попадёт сюда. После подтверждения запишется расход на дату чека и приход товаров на склад.')}</p>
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
    {list && st?.confirm && items && <div className="receiptlist">
      <div className="receiptlist-head"><h4>{tr(all ? 'Обработанные чеки (60 дней)' : 'Чеки на подтверждение')}</h4>
        <span className="actions"><button className="textbtn" type="button" onClick={() => setAll(v => !v)}>{tr(all ? 'Показать ожидающие' : 'Показать обработанные')}</button><button className="iconbtn" type="button" aria-label={tr('Обновить')} onClick={() => void load()}><RefreshCw size={16}/></button></span></div>
      {!shown.length && <p className="muted">{tr(all ? 'Обработанных чеков нет' : 'Новых чеков нет')}</p>}
      {shown.map(item => <ReceiptCard key={item.id + item.status} item={item} categories={items.categories} products={items.products} working={working} money={money} tr={tr}
        onConfirm={body => decide('receipts/confirm', {id: item.id, ...body})} onReject={reason => decide('receipts/reject', {id: item.id, reason})} onReread={() => decide('receipts/reread', {id: item.id})}/>)}
    </div>}
    {st?.admin && st.tokenSet && (changing ? tokenForm : <button className="textbtn" type="button" onClick={() => setChanging(true)}>{tr('Сменить токен бота')}</button>)}
    {error && <p className="debttext">{tr(error)}</p>}
  </section>;
}

function ReceiptCard({item, categories, products, working, money, tr, onConfirm, onReject, onReread}: {
  item: Item; categories: string[]; products: Row[]; working: boolean; money: (n: number) => string; tr: (s: string) => string;
  onConfirm: (body: {date: string; category: string; total: number; withNew: boolean; manual?: {shop: string; lines: Row[]}}) => void; onReject: (reason: string) => void; onReread: () => void;
}) {
  const p = item.plan, waiting = item.status === 'wait';
  // by hand: a faded receipt the AI could not read, or its lines corrected
  const [hand, setHand] = useState(false);
  const [shop, setShop] = useState(p?.shop ?? '');
  const [drafts, setDrafts] = useState<Draft[]>(() => p ? [...p.stock, ...p.onlyExpense].map(draftOf) : []);
  const blank: Draft = {productId: '', name: '', amount: '', unit: 'base', sum: ''};
  const setDraft = (i: number, patch: Partial<Draft>) => setDrafts(list => list.map((d, j) => j === i ? {...d, ...patch} : d));
  const linesSum = drafts.reduce((v, d) => v + moneyValue(d.sum), 0);
  function manualLines() {
    return drafts.filter(d => moneyValue(d.sum) > 0 || (d.productId && Number(d.amount) > 0)).map(d => {
      const product = products.find(x => x.id === d.productId), amount = Number(String(d.amount).replace(',', '.')), sum = moneyValue(d.sum);
      if (!product || !(amount > 0)) return {name: d.name || product?.name || tr('Без названия'), sum};
      const m = movementOf(product, amount, d.unit, sum / amount);
      return {name: product.name, productId: product.id, qty: m.qty, ...(m.entered ? {entered: m.entered} : {}), sum};
    });
  }
  const [date, setDate] = useState(p?.date ?? new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10));
  const [category, setCategory] = useState(p?.category ?? 'Продукты');
  const [total, setTotal] = useState(groupDigits(p?.total ?? ''));
  const [withNew, setWithNew] = useState(false);
  // a long receipt photographed in parts: every part, in order
  const photos = Array.from({length: Math.max(1, item.photos || 1)}, (_, n) => '/api/calls/receipts/photo?id=' + encodeURIComponent(item.id) + (n ? '&n=' + n : ''));
  const kinds = categories.includes(category) ? categories : [category, ...categories];
  return <article className={'receiptcard ' + item.status}>
    <div className="receiptphoto">{photos.map((src, n) => <a key={n} href={src} target="_blank" rel="noreferrer" title={tr('Открыть фото чека')}><img src={src} alt={tr('Фото чека') + (photos.length > 1 ? ' ' + (n + 1) : '')} loading="lazy"/></a>)}
      {photos.length > 1 && <small className="muted">{tr('Частей')}: {photos.length}</small>}</div>
    <div className="receiptbody">
      <div className="receipttop"><strong>{p?.shop || tr('Чек')}</strong>{item.where && <span className="badge">📍 {item.where}</span>}<span className={'badge ' + (waiting ? 'orange' : item.status === 'done' ? 'green' : '')}>{tr(statusText[item.status] ?? item.status)}</span>
        <small className="muted">{tr('Прислал')}: {item.sender} · {item.at}{item.decidedBy ? ' · ' + item.decidedBy + ' ' + item.decidedAt : ''}</small></div>
      {!p && <p className="debttext">{tr('AI не прочитал чек')}{item.error ? ': ' + item.error : ''}</p>}
      {p && !hand && <>
        {p.stock.length > 0 && <div className="receiptlines"><small>{tr('Приход на склад')}</small><ul>{p.stock.map((l, i) => <li key={i}><span>{l.name}{l.isNew ? ' (' + tr('новый') + ')' : ''} — {l.amount}</span><b>{money(l.sum)}</b></li>)}</ul></div>}
        {p.onlyExpense.length > 0 && <div className="receiptlines"><small>{tr('Только в расходе (нет на складе)')}</small><ul>{p.onlyExpense.map((l, i) => <li key={i}><span>{l.name}{l.why ? <em className="muted"> · {l.why}</em> : ''}</span><b>{money(l.sum)}</b></li>)}</ul></div>}
        {waiting && p.warnings.map((w, i) => <p key={i} className="warntext">⚠️ {w}</p>)}
        {waiting && item.dup && <p className="warntext">⚠️ {tr('Такой же чек уже подтверждён')} {item.dup}</p>}
        {waiting && item.twin && <p className="warntext">⚠️ {tr('Такой же чек уже ждёт подтверждения (прислан')} {item.twin}) — {tr('подтвердите один, другой отклоните')}</p>}
        {!waiting && <p><b>{tr('Расход')}: {money(p.total)} {tr('сум')}</b> · {p.category} · {p.date}</p>}
      </>}
      {item.note && <p className="muted">{tr('Причина')}: {item.note}</p>}
      {waiting && hand && <div className="receipthand">
        <label className="receiptshop">{tr('Магазин / продавец')}<input value={shop} onChange={e => setShop(e.target.value)}/></label>
        <table><thead><tr><th>{tr('Товар склада')}</th><th>{tr('Название (если нет на складе)')}</th><th>{tr('Количество')}</th><th>{tr('Единица')}</th><th>{tr('Сумма, сум')}</th><th/></tr></thead>
          <tbody>{drafts.map((d, i) => { const product = products.find(x => x.id === d.productId), units = unitChoices(product, tr); return <tr key={i}>
            <td><select value={d.productId} onChange={e => setDraft(i, {productId: e.target.value, unit: unitChoices(products.find(x => x.id === e.target.value))[0]?.key ?? 'base'})}><option value="">{tr('— только расход —')}</option>{products.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>
            <td><input value={d.name} disabled={!!d.productId} onChange={e => setDraft(i, {name: e.target.value})}/></td>
            <td><input inputMode="decimal" value={d.amount} disabled={!d.productId} onChange={e => setDraft(i, {amount: e.target.value})}/></td>
            <td><select value={d.unit} disabled={!d.productId || units.length < 2} onChange={e => setDraft(i, {unit: e.target.value})}>{units.map(u => <option key={u.key} value={u.key}>{u.label}</option>)}</select></td>
            <td><input className="moneyinput" inputMode="numeric" value={d.sum} onInput={e => setDraft(i, {sum: regroup(e.currentTarget)})} onChange={() => {}}/></td>
            <td><button className="iconbtn" type="button" aria-label={tr('Удалить строку')} onClick={() => setDrafts(list => list.filter((_, j) => j !== i))}><Trash2 size={15}/></button></td>
          </tr>; })}</tbody></table>
        <div className="actions"><button className="textbtn" type="button" onClick={() => setDrafts(list => [...list, blank])}><Plus size={15}/>{tr('Добавить строку')}</button>
          <span className="muted">{tr('Сумма строк')}: <b>{money(linesSum)}</b> {tr('сум')}</span>{linesSum > 0 && moneyValue(total) !== linesSum && <button className="textbtn" type="button" onClick={() => setTotal(groupDigits(linesSum))}>{tr('Взять как сумму расхода')}</button>}</div>
      </div>}
      {waiting && (p || hand) && <div className="receiptform">
        <label>{tr('Дата расхода')}<input type="date" value={date} onChange={e => setDate(e.target.value)}/></label>
        <label>{tr('Вид расхода')}<select value={category} onChange={e => setCategory(e.target.value)}>{kinds.map(k => <option key={k} value={k}>{tr(k)}</option>)}</select></label>
        <label>{tr('Сумма расхода, сум')}<input className="moneyinput" inputMode="numeric" value={total} onInput={e => setTotal(regroup(e.currentTarget))} onChange={() => {}}/></label>
        {p?.canNew && !hand && <label className="receiptnew"><input type="checkbox" checked={withNew} onChange={e => setWithNew(e.target.checked)}/>{tr('Открыть на складе товары, которых нет')}</label>}
      </div>}
      {waiting && <div className="actions">
        {(p || hand) && <button className="primary" disabled={working || moneyValue(total) <= 0 || !date} onClick={() => onConfirm({date, category, total: moneyValue(total), withNew: withNew && !hand, ...(hand ? {manual: {shop, lines: manualLines()}} : {})})}><Check size={16}/>{tr('Подтвердить')}</button>}
        {!hand && <button disabled={working} onClick={() => { setHand(true); if (!drafts.length) setDrafts([blank]); }}><PenLine size={15}/>{tr(p ? 'Исправить вручную' : 'Ввести вручную')}</button>}
        {hand && p && <button className="textbtn" disabled={working} onClick={() => setHand(false)}>{tr('Как прочитал AI')}</button>}
        {!p && !hand && <button disabled={working} onClick={onReread}><RefreshCw size={15}/>{tr('Прочитать ещё раз')}</button>}
        <button disabled={working} onClick={() => { const reason = window.prompt(tr('Причина отклонения (её увидит отправитель)'), ''); if (reason !== null) onReject(reason); }}><X size={16}/>{tr('Отклонить')}</button>
      </div>}
    </div>
  </article>;
}
