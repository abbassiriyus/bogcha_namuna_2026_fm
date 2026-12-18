'use client';
// A child's account, opened from the balance on «Дети и родители» (the user, 18.12: «balansni bosganimizda bolaning to'lovlar
// tarixi va qancha kelishlar bo'lsa, har oy hisobida qanchadan to'lovlar olindi … bog'cha puli, to'lagan puli naqd yoki
// karta/terminal yoki plastik kategoriyaga bo'linishi kerak; filtrda to'lov turi; qarzdorlar haqdorlar ko'rinishi kerak»):
// month by month — the fee, the days the child came and missed, charged, discounts, paid by each payment type, the debt or
// the advance at the month's end; under it every operation, filtered by kind and by payment type, with totals.
import {useMemo, useState} from 'react';
import {Plus, Trash2} from 'lucide-react';
import {useInterface} from '../lib/language';
import {isAttendanceEntry, isPresent, paymentMethodKey, paymentMethodLabel, streamColumns, type Row, type State} from '../lib/model';
import {takerName, takerOf} from './cash';
import {mergeSplit} from '../lib/cash-sheet';

const PLUS = new Set(['charge', 'refund']), MINUS = new Set(['payment', 'credit']);
const sign = (l: Row) => PLUS.has(l.type) ? Number(l.amount) || 0 : MINUS.has(l.type) ? -(Number(l.amount) || 0) : 0;
const opName: Record<string, string> = {charge: 'Начисление', payment: 'Оплата', credit: 'Скидка / зачёт', refund: 'Возврат'};
const dmy = (d: string) => String(d).split('-').reverse().join('.');
const monthName = (m: string, language: 'ru' | 'uz') => {
  const [y, n] = m.split('-').map(Number);
  const ru = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const uz = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
  return (language === 'uz' ? uz : ru)[n - 1] + ' ' + y;
};
const nextMonth = (m: string) => { const [y, n] = m.split('-').map(Number); return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`; };

export type MonthRow = {
  month: string; fee: number; plan: string; came: number; sick: number; leave: number; noWhy: number;
  charged: number; credit: number; paidBy: Record<string, number>; paid: number; refund: number; end: number;
};
/** The child's account by month, oldest first, from the first record to this month. */
export function accountMonths(s: State, child: Row, today: string): MonthRow[] {
  const lines = s.ledger.filter(l => l.childId === child.id && !l.void), marks = s.attendance.filter(a => a.childId === child.id);
  const dates = [...lines.map(l => String(l.date)), ...marks.map(a => String(a.date)), String(child.start || '')].filter(d => /^\d{4}-\d{2}/.test(d)).sort();
  const last = today.slice(0, 7);
  if (!dates.length) return [];
  const out: MonthRow[] = [];
  let run = 0;
  for (let m = dates[0].slice(0, 7); m <= last; m = nextMonth(m)) {
    const ml = lines.filter(l => String(l.date).startsWith(m)), mm = marks.filter(a => String(a.date).startsWith(m));
    const sum = (type: string) => ml.filter(l => l.type === type).reduce((v, l) => v + (Number(l.amount) || 0), 0);
    const paidBy: Record<string, number> = {};
    for (const l of ml) if (l.type === 'payment') { const k = paymentMethodKey(String(l.method || '')); paidBy[k] = (paidBy[k] ?? 0) + (Number(l.amount) || 0); }
    run += ml.reduce((v, l) => v + sign(l), 0);
    const period = s.tuition?.[m + ':' + child.id];
    out.push({month: m, fee: period ? Number(period.rate) || 0 : (Number(child.fee) || 0) - (Number(child.discount) || 0), plan: String(period?.plan ?? child.plan ?? ''),
      came: mm.filter(a => isPresent(String(a.status))).length, sick: mm.filter(a => a.status === 'Болезнь').length,
      leave: mm.filter(a => a.status === 'По заявлению').length, noWhy: mm.filter(a => a.status === 'Нет причины').length,
      charged: sum('charge'), credit: sum('credit'), paidBy, paid: sum('payment'), refund: sum('refund'), end: run});
  }
  return out;
}

export function ChildAccount({s, child, today, onPay, onVoid}: {s: State; child: Row; today: string; onPay?: () => void; onVoid?: (line: Row) => void}) {
  const {tr, money, language} = useInterface();
  const [method, setMethod] = useState('');
  const [kind, setKind] = useState('');
  const months = useMemo(() => accountMonths(s, child, today), [s, child, today]);
  const label = (k: string) => paymentMethodLabel(k, language) || tr('Тип не указан');
  const methods = streamColumns(months.flatMap(r => Object.keys(r.paidBy)));
  const lines = mergeSplit(s.ledger.filter(l => l.childId === child.id && !l.void).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const shown = lines.filter(l => (!kind || l.type === kind) && (!method || l.type === 'payment' && Boolean(l.parts[method])));
  const total = months.reduce((t, r) => {
    t.came += r.came; t.sick += r.sick; t.leave += r.leave; t.noWhy += r.noWhy; t.charged += r.charged; t.credit += r.credit; t.paid += r.paid; t.refund += r.refund;
    for (const [k, v] of Object.entries(r.paidBy)) t.paidBy[k] = (t.paidBy[k] ?? 0) + v;
    return t;
  }, {came: 0, sick: 0, leave: 0, noWhy: 0, charged: 0, credit: 0, paid: 0, refund: 0, paidBy: {} as Record<string, number>});
  const now = months.at(-1)?.end ?? 0;
  const state = (v: number) => v > 0 ? <span className="debttext">{tr('Долг')} {money(v)}</span> : v < 0 ? <span className="goodtext">{tr('Аванс')} {money(-v)}</span> : <span className="muted">{tr('Оплачено')}</span>;
  const shownIn = shown.reduce((v, l) => v + sign(l), 0);
  const group = s.groups.find(g => g.id === child.groupId)?.name ?? tr('Без группы');
  const fee = (Number(child.fee) || 0) - (Number(child.discount) || 0);

  return <div className="acct">
    <div className="childheader"><div><span className="eyebrow">{tr('ЛИЦЕВОЙ СЧЁТ')}</span><h2>{child.name}</h2>
      <p>{group} · {tr(String(child.status))} · {tr('Плата за сад')}: {money(fee)} {tr('сум')} {tr(child.plan === 'За день' ? 'в день' : 'в месяц')}</p></div>
      {onPay && <button className="primary" type="button" onClick={onPay}><Plus size={16}/>{tr('Принять оплату')}</button>}</div>

    <div className="metricrow cashmetrics acct-metrics">
      <div><span>{tr('Сейчас')}</span><strong className="acct-now">{state(now)}</strong><small>{now > 0 ? tr('ребёнок должен саду') : now < 0 ? tr('сад должен ребёнку (переплата)') : tr('долга и переплаты нет')}</small></div>
      <div><span>{tr('Начислено за всё время')}</span><strong>{money(total.charged)} <small>{tr('сум')}</small></strong><small>{tr('скидки и зачёты')}: {money(total.credit)}</small></div>
      <div><span>{tr('Оплачено за всё время')}</span><strong className="goodtext">{money(total.paid)} <small>{tr('сум')}</small></strong><small>{methods.map(k => label(k) + ' ' + money(total.paidBy[k] ?? 0)).join(' · ')}</small></div>
      <div><span>{tr('Посещения за всё время')}</span><strong>{total.came} <small>{tr('дн.')}</small></strong><small>{tr('болел')} {total.sick} · {tr('по заявлению')} {total.leave} · {tr('без причины')} {total.noWhy}</small></div>
    </div>

    <section className="panel"><div className="panelhead"><div><h3>{tr('По месяцам')}</h3><p>{tr('сколько пришёл, сколько начислено и сколько оплачено каждым типом оплаты')}</p></div></div>
      <div className="tablewrap"><table className="acct-table"><thead>
        <tr><th rowSpan={2}>{tr('Месяц')}</th><th rowSpan={2}>{tr('Плата за сад')}</th><th colSpan={methods.length + 1}>{tr('Оплачено')}</th><th colSpan={4}>{tr('Посещение, дней')}</th><th rowSpan={2}>{tr('Начислено')}</th><th rowSpan={2}>{tr('Скидка / зачёт')}</th>{total.refund > 0 && <th rowSpan={2}>{tr('Возврат')}</th>}<th rowSpan={2}>{tr('На конец месяца')}</th></tr>
        <tr>{methods.map(k => <th key={k}>{label(k)}</th>)}<th>{tr('Всего')}</th><th>{tr('Пришёл')}</th><th>{tr('Болел')}</th><th>{tr('По заявл.')}</th><th>{tr('Без причины')}</th></tr></thead>
        <tbody>{months.map(r => <tr key={r.month}><td><strong>{monthName(r.month, language)}</strong></td><td>{money(r.fee)}{r.plan === 'За день' && <small>{tr('в день')}</small>}</td>
          {methods.map(k => <td key={k}>{r.paidBy[k] ? money(r.paidBy[k]) : ''}</td>)}<td className="goodtext"><strong>{r.paid ? money(r.paid) : ''}</strong></td>
          <td>{r.came || ''}</td><td>{r.sick || ''}</td><td>{r.leave || ''}</td><td>{r.noWhy || ''}</td>
          <td>{r.charged ? money(r.charged) : ''}</td><td>{r.credit ? money(r.credit) : ''}</td>
          {total.refund > 0 && <td>{r.refund ? money(r.refund) : ''}</td>}<td>{state(r.end)}</td></tr>)}
          {months.length > 0 && <tr className="totalrow"><td>{tr('Итого')}</td><td></td>{methods.map(k => <td key={k}>{money(total.paidBy[k] ?? 0)}</td>)}<td>{money(total.paid)}</td>
            <td>{total.came}</td><td>{total.sick}</td><td>{total.leave}</td><td>{total.noWhy}</td><td>{money(total.charged)}</td><td>{money(total.credit)}</td>{total.refund > 0 && <td>{money(total.refund)}</td>}<td>{state(now)}</td></tr>}</tbody></table>
        {!months.length && <p className="empty muted">{tr('Записей по счёту пока нет')}</p>}</div>
    </section>

    <section className="panel"><div className="panelhead"><div><h3>{tr('История операций')}</h3><p>{tr('все начисления, оплаты, скидки и возвраты')}</p></div></div>
      <div className="toolbar reporttools">
        <select aria-label={tr('Операция')} value={kind} onChange={e => setKind(e.target.value)}><option value="">{tr('Все операции')}</option>{Object.entries(opName).map(([k, v]) => <option key={k} value={k}>{tr(v)}</option>)}</select>
        <select aria-label={tr('Тип оплаты')} value={method} onChange={e => setMethod(e.target.value)}><option value="">{tr('Все типы оплаты')}</option>{methods.map(k => <option key={k} value={k}>{label(k)}</option>)}</select>
      </div>
      <div className="tablewrap"><table className="acct-ops"><thead><tr><th>{tr('Дата')}</th><th>{tr('Операция')}</th><th>{tr('Сумма, сум')}</th><th>{tr('Тип оплаты')}</th><th>{tr('Кто записал')}</th><th>{tr('Комментарий')}</th>{onVoid && <th></th>}</tr></thead>
        <tbody>{shown.map(l => <tr key={l.id}><td>{dmy(l.date)}</td><td>{tr(opName[l.type] ?? l.type)}</td>
          <td className={MINUS.has(l.type) ? 'goodtext' : 'debttext'}>{MINUS.has(l.type) ? '−' : '+'}{money(Number(l.amount) || 0)}</td>
          <td>{Object.entries(l.parts).map(([k, v], _i, all) => label(k) + (all.length > 1 ? ' ' + money(v) : '')).join(' + ')}</td><td>{tr(takerName(s, takerOf(s, l)))}</td><td><small>{l.note}</small></td>
          {onVoid && <td>{!isAttendanceEntry(l) && !l.monthDiscount && <button type="button" className="iconbtn dangerbtn" title={tr('Удалить операцию')} aria-label={tr('Удалить операцию')} onClick={() => onVoid(l)}><Trash2 size={15}/></button>}</td>}</tr>)}
          {shown.length > 0 && <tr className="totalrow"><td>{tr('Итого')}</td><td>{shown.length} {tr('операций')}</td><td>{shownIn > 0 ? '+' : shownIn < 0 ? '−' : ''}{money(Math.abs(shownIn))}</td>
            <td colSpan={onVoid ? 4 : 3}>{tr('плюс — долг растёт, минус — оплачено или списано')}</td></tr>}</tbody></table>
        {!shown.length && <p className="empty muted">{tr('Операций нет')}</p>}</div>
    </section>
  </div>;
}
