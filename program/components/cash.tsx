'use client';
// «Kassa»: the cashier takes payments from parents; everyone with the right sees who took which payment, when and how.
// The owner uses it to check each cashier: totals by person and by payment method for any period.
import {useMemo, useState} from 'react';
import {Download, Plus, Search, Wallet} from 'lucide-react';
import {useInterface} from '../lib/language';
import {paymentMethodLabel, type Row, type State} from '../lib/model';

type Props = {s: State; today: string; canTake: boolean; onPay: () => void; onChild?: (child: Row) => void; onExport: (name: string, rows: string[][]) => void};

// The person who recorded a line: stored on new lines, taken from the change history for older ones.
export function takerOf(s: State, line: Row): string {
  if (line.by) return String(line.by);
  return String(s.audit?.find(a => a.id === line.id)?.actor ?? '');
}
export function takerName(s: State, email: string): string {
  if (!email) return '—';
  if (s.takerNames?.[email]) return s.takerNames[email];
  const member = s.access?.members.find(m => m.email === email);
  const staff = member && s.staff.find(x => x.id === member.staffId);
  if (staff) return staff.name;
  if (/^admin@/.test(email) || email === 'owner') return 'Владелец сада';
  return email.split('@')[0];
}

export function CashDesk({s, today, canTake, onPay, onChild, onExport}: Props) {
  const {tr, money, language} = useInterface();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [who, setWho] = useState('');
  const [method, setMethod] = useState('');
  const [query, setQuery] = useState('');
  const child = (id: string) => s.children.find(c => c.id === id);
  const lines = useMemo(() => s.ledger
    .filter(l => (l.type === 'payment' || l.type === 'refund') && !l.void && l.date >= from && l.date <= to)
    .map((l): Row => ({...l, taker: takerOf(s, l)}))
    .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0), [s, from, to]);
  const takers = [...new Set(lines.map(l => l.taker))];
  const methods = [...new Set(lines.map(l => String(l.method || '')))];
  const q = query.trim().toLowerCase();
  const shown = lines.filter(l => (!who || l.taker === who) && (!method || l.method === method) && (!q || String(child(l.childId)?.name ?? '').toLowerCase().includes(q)));
  const sign = (l: Row) => l.type === 'refund' ? -l.amount : l.amount;
  const total = shown.reduce((a, l) => a + sign(l), 0);
  // control table: who took how much, by payment method
  const grid = new Map<string, Map<string, number>>();
  for (const l of shown) {
    const row = grid.get(l.taker) ?? grid.set(l.taker, new Map()).get(l.taker)!;
    row.set(l.method || '', (row.get(l.method || '') ?? 0) + sign(l));
  }
  const gridMethods = [...new Set(shown.map(l => String(l.method || '')))];
  const label = (m: string) => paymentMethodLabel(m, language) || '—';
  const lastMonth = (() => { const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(0); return d.toISOString().slice(0, 10); })();
  function exportCsv() {
    onExport('kassa-' + from + '-' + to + '.csv', [
      [tr('Дата'), tr('Ребёнок'), tr('Операция'), tr('Сумма, сум'), tr('Тип оплаты'), tr('Кто принял'), tr('Комментарий')],
      ...shown.map(l => [l.date, child(l.childId)?.name ?? '', tr(l.type === 'refund' ? 'Возврат' : 'Оплата'), String(sign(l)), label(l.method), tr(takerName(s, l.taker)), l.note ?? '']),
    ]);
  }
  return <>
    <div className="pagehead"><div><h1>{tr('Касса')}</h1><p>{tr('Приём оплат от родителей: кто, когда и сколько принял')}</p></div>
      <div className="actions"><button onClick={exportCsv}><Download size={16}/>{tr('Скачать CSV для Excel')}</button>{canTake && <button className="primary" onClick={onPay}><Plus size={17}/>{tr('Принять оплату')}</button>}</div></div>
    <div className="metricrow cashmetrics">
      <div><span>{tr('Принято за период')}</span><strong>{money(total)} <small>{tr('сум')}</small></strong><small>{shown.filter(l => l.type === 'payment').length} {tr('оплат')}</small></div>
      {gridMethods.map(m => <div key={m}><span>{label(m)}</span><strong>{money(shown.filter(l => (l.method || '') === m).reduce((a, l) => a + sign(l), 0))} <small>{tr('сум')}</small></strong></div>)}
    </div>
    <section className="panel cash">
      <div className="toolbar reporttools">
        <label className="inline">{tr('с')}<input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)}/></label>
        <label className="inline">{tr('по')}<input type="date" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)}/></label>
        <span className="presets">
          <button type="button" className="textbtn" onClick={() => { setFrom(today); setTo(today); }}>{tr('Сегодня')}</button>
          <button type="button" className="textbtn" onClick={() => { setFrom(today.slice(0, 8) + '01'); setTo(today); }}>{tr('Этот месяц')}</button>
          <button type="button" className="textbtn" onClick={() => { setFrom(lastMonth.slice(0, 8) + '01'); setTo(lastMonth); }}>{tr('Прошлый месяц')}</button>
        </span>
        <select aria-label={tr('Кто принял')} value={who} onChange={e => setWho(e.target.value)}><option value="">{tr('Все кассиры')}</option>{takers.map(t => <option key={t} value={t}>{tr(takerName(s, t))}</option>)}</select>
        <select aria-label={tr('Тип оплаты')} value={method} onChange={e => setMethod(e.target.value)}><option value="">{tr('Все типы оплаты')}</option>{methods.map(m => <option key={m} value={m}>{label(m)}</option>)}</select>
        <div className="search"><Search size={17}/><input placeholder={tr('Имя ребёнка')} value={query} onChange={e => setQuery(e.target.value)}/></div>
      </div>
      {grid.size > 0 && <div className="tablewrap cashgrid"><table><thead><tr><th>{tr('Кто принял')}</th>{gridMethods.map(m => <th key={m}>{label(m)}</th>)}<th>{tr('Итого')}</th></tr></thead>
        <tbody>{[...grid].map(([t, row]) => <tr key={t}><td><strong>{tr(takerName(s, t))}</strong></td>{gridMethods.map(m => <td key={m}>{money(row.get(m) ?? 0)}</td>)}<td><strong>{money([...row.values()].reduce((a, b) => a + b, 0))}</strong></td></tr>)}</tbody></table></div>}
      <div className="tablewrap"><table><thead><tr><th>{tr('Дата')}</th><th>{tr('Ребёнок')}</th><th>{tr('Сумма, сум')}</th><th>{tr('Тип оплаты')}</th><th>{tr('Кто принял')}</th><th>{tr('Комментарий')}</th></tr></thead>
        <tbody>{shown.map(l => { const c = child(l.childId); return <tr key={l.id}>
          <td>{l.date.split('-').reverse().join('.')}</td>
          <td>{c && onChild ? <button className="textbtn" type="button" onClick={() => onChild(c)}><strong>{c.name}</strong></button> : <strong>{c?.name ?? '—'}</strong>}</td>
          <td className={l.type === 'refund' ? 'debttext' : 'goodtext'}>{l.type === 'refund' ? '−' : ''}{money(l.amount)}{l.type === 'refund' && <small>{tr('Возврат')}</small>}</td>
          <td>{label(l.method)}</td><td>{tr(takerName(s, l.taker))}</td><td><small>{l.note}</small></td></tr>; })}</tbody></table>
        {!shown.length && <p className="empty muted"><Wallet size={16}/> {tr('За выбранный период оплат нет')}</p>}</div>
    </section>
  </>;
}
