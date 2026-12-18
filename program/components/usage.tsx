'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, Download } from 'lucide-react';
import { useInterface } from '../lib/language';
import { balance, billsByDays, today, type State } from '../lib/model';
import { billingDays, filterUsage, usageFilters, usageRows, usageTotals, type ChildUsage, type UsageFilter } from '../lib/usage';

// Money of each child counted by the days the child came: a month is 25 days, the daily price is the tariff / 25.
// With a forecast to the end of the month: the child keeps coming on every school day left and the parents pay nothing more.
// Shown on the dashboard (short) and in the reports (all children, with export).
const filterLabels: Record<UsageFilter, string> = {
  all: 'Все дети', paidMonth: 'Оплатили в этом месяце', unpaidMonth: 'Не оплатили в этом месяце',
  debt: 'Должники сейчас', endDebt: 'Будут должны к концу месяца', money: 'С остатком денег',
};
const weekKey = 'namuna-school-week';

export function UsagePanel({s, month, compact, onOpen, onChild, onExport, onRefund, onSettings}: {
  s: State; month: string; compact?: boolean;
  onOpen?: () => void; onChild?: (child: ChildUsage['child']) => void;
  onRefund?: (child: ChildUsage['child'], amount: number) => void; onSettings?: () => void;
  onExport?: (headings: string[], rows: (string | number)[][]) => void;
}) {
  const {tr, money, short} = useInterface();
  const [filter, setFilter] = useState<UsageFilter>('all');
  const [week, setWeek] = useState<5 | 6>(6);
  useEffect(() => { try { if (localStorage.getItem(weekKey) === '5') setWeek(5); } catch { /* storage may be off */ } }, []);
  function chooseWeek(value: 5 | 6) { setWeek(value); try { localStorage.setItem(weekKey, String(value)); } catch { /* storage may be off */ } }

  const now = today();
  const current = month === now.slice(0, 7);
  const all = usageRows(s, month, current ? {today: now, week} : undefined);
  const totals = usageTotals(all);
  const order = (r: ChildUsage) => current ? r.endLeft : r.left;
  // debts first (largest first), then the most money left
  const rows = filterUsage(all, filter).sort((a, b) => order(a) - order(b));
  const shown = compact ? rows.slice(0, 6) : rows;
  const sum = (value: number) => <span className="nowrap">{money(Math.round(value))}<span className="unit">{tr(' сум')}</span></span>;
  const days = (n: number) => `${n} ${tr('дн.')}`;
  const byDays = billsByDays(s);
  // what can be given back now: with by-days billing the child's account itself, otherwise the attendance figure
  const refundable = (r: ChildUsage) => byDays ? Math.max(0, -balance(s, r.child.id)) : Math.max(0, r.left);
  const balanceCell = (value: number, leftDays?: number) => value > 0
    ? <><span className="goodtext">{sum(value)}</span><small>{tr('осталось')}{leftDays !== undefined ? ' · ' + days(leftDays) : ''}</small></>
    : value < 0 ? <><span className="debttext">{sum(-value)}</span><small>{tr('долг')}</small></>
    : <span className="muted">{tr('Ровно')}</span>;

  function exportRows() {
    onExport?.(['Ребёнок', 'Плата за сад, сум', 'Цена дня, сум', 'Пришёл за месяц, дней', 'Стоимость дней месяца, сум', 'Оплачено в месяце, сум', 'Оплачено всего, сум',
      'Оплачено дней', 'Остаток, сум', 'Остаток, дней', 'Долг, сум', ...(current ? ['Ещё учебных дней', 'Прогноз на конец месяца, сум'] : [])],
      rows.map(r => [r.child.name, Math.max(0, r.child.fee - r.child.discount), Math.round(r.rate), r.monthDays, r.monthCost, r.monthPaid, r.paid,
        r.paidDays, Math.max(0, r.left), r.leftDays, Math.max(0, -r.left), ...(current ? [r.aheadDays, r.endLeft] : [])]));
  }

  return <section className="panel usage">
    <div className="panelhead">
      <div><h3>{tr('Расчёт по посещениям')}</h3><p>{tr('Месяц = 25 дней · цена дня = плата за сад / 25 · больше 25 дней — плата за сад из карточки').replaceAll('25', String(billingDays(s)))}</p></div>
      {compact && onOpen && <button className="textbtn" onClick={onOpen}>{tr('Все дети')} <ArrowUpRight size={15}/></button>}
      {!compact && onExport && rows.length > 0 && <button onClick={exportRows}><Download size={16}/>{tr('CSV для Excel')}</button>}
    </div>
    <div className="usagemetrics">
      <button type="button" className={filter === 'money' ? 'chosen' : ''} onClick={() => setFilter(filter === 'money' ? 'all' : 'money')}><span>{tr('Осталось денег у родителей')}</span><strong className="goodtext">{short(totals.left)}<small>{tr(' сум')}</small></strong><small>{totals.withMoney} {tr('детей с остатком')}</small></button>
      <button type="button" className={filter === 'debt' ? 'chosen' : ''} onClick={() => setFilter(filter === 'debt' ? 'all' : 'debt')}><span>{tr('Долг по посещениям')}</span><strong className={totals.debt ? 'debttext' : ''}>{short(totals.debt)}<small>{tr(' сум')}</small></strong><small>{totals.inDebt} {tr('детей с долгом')}</small></button>
      {current
        ? <button type="button" className={'forecast' + (filter === 'endDebt' ? ' chosen' : '')} onClick={() => setFilter(filter === 'endDebt' ? 'all' : 'endDebt')}><span>{tr('Прогноз на конец месяца')}</span><strong className={totals.endDebt ? 'debttext' : ''}>{short(totals.endDebt)}<small>{tr(' сум долга')}</small></strong><small>{totals.endInDebt} {tr('детей будут должны, если придут во все дни и не оплатят')}</small></button>
        : <div><span>{tr('Посещения за месяц')}</span><strong>{totals.monthDays}<small>{' ' + tr('дн.')}</small></strong><small>{tr('на сумму')} {short(totals.monthCost)} {tr('сум')}</small></div>}
    </div>
    <div className="toolbar usagetools">
      <select value={filter} onChange={e => setFilter(e.target.value as UsageFilter)} aria-label={tr('Фильтр по оплате')}>
        {usageFilters.filter(f => current || f !== 'endDebt').map(f => <option key={f} value={f}>{tr(filterLabels[f])} ({filterUsage(all, f).length})</option>)}
      </select>
      {current && <select value={week} onChange={e => chooseWeek(Number(e.target.value) === 5 ? 5 : 6)} aria-label={tr('Учебная неделя для прогноза')}>
        <option value={6}>{tr('Прогноз: 6-дневная неделя (пн–сб)')}</option>
        <option value={5}>{tr('Прогноз: 5-дневная неделя (пн–пт)')}</option>
      </select>}
    </div>
    <div className="tablewrap">
      <table>
        <thead><tr>
          <th>{tr('Ребёнок')}</th><th>{tr('Цена дня')}</th><th>{tr('Пришёл за месяц')}</th>
          {!compact && <th>{tr('Стоимость дней месяца')}</th>}
          <th>{tr('Оплачено')}</th><th>{tr('Остаток / долг сейчас')}</th>
          {current && <th>{tr('К концу месяца')}</th>}
        </tr></thead>
        <tbody>{shown.map(r => <tr key={r.child.id}>
          <td>{onChild ? <button className="textbtn" type="button" onClick={() => onChild(r.child)}><strong>{r.child.name}</strong></button> : <strong>{r.child.name}</strong>}
            <small>{money(Math.max(0, r.child.fee - r.child.discount))} {tr(r.daily ? 'сум в день' : 'сум в месяц')}</small></td>
          <td>{sum(r.rate)}</td>
          <td>{days(r.monthDays)}{!r.daily && r.monthDays > billingDays(s) && <small>{tr('считается как плата за сад')}</small>}</td>
          {!compact && <td>{sum(r.monthCost)}</td>}
          <td>{sum(r.paid)}<small>{r.paidDays} {tr('дн. оплачено')}{r.monthPaid > 0 ? '' : ' · ' + tr('в этом месяце нет оплаты')}</small></td>
          <td>{balanceCell(r.left, r.leftDays)}{onRefund && refundable(r) > 0 && <button className="textbtn refundbtn" type="button" onClick={() => onRefund(r.child, refundable(r))}>{tr('Вернуть остаток')}</button>}</td>
          {current && <td>{balanceCell(r.endLeft)}<small>{tr('ещё')} {days(r.aheadDays)} → {days(r.endMonthDays)} {tr('за месяц')}</small></td>}
        </tr>)}
        {shown.length > 0 && <tr className="totalrow"><td>{tr('Итого')}: {shown.length}</td><td></td><td>{days(shown.reduce((v, r) => v + r.monthDays, 0))}</td>
          {!compact && <td>{sum(shown.reduce((v, r) => v + r.monthCost, 0))}</td>}<td>{sum(shown.reduce((v, r) => v + r.paid, 0))}</td>
          <td><span className="debttext">{tr('Долг')}: {sum(-shown.reduce((v, r) => v + Math.min(0, r.left), 0))}</span><small>{tr('Остаток')}: {money(shown.reduce((v, r) => v + Math.max(0, r.left), 0))} {tr('сум')}</small></td>
          {current && <td></td>}</tr>}</tbody>
      </table>
      {!rows.length && <p className="muted hint">{tr(all.length ? 'По выбранному фильтру никого нет.' : 'Нет детей с посещениями или оплатами.')}</p>}
    </div>
    {compact && rows.length > shown.length && <p className="muted hint">{tr('Показаны первые 6 детей: сначала долги, потом наибольшие остатки.')}</p>}
    <p className="muted hint">{byDays
      ? tr('Начисления ведутся так же: каждый день посещения — 1/25 платы за сад. Учитываются оплаты за обучение; пробные дни бесплатны.').replaceAll('25', String(billingDays(s)))
      : <>{tr('Это расчёт по фактическим дням и не меняет начисления. Учитываются оплаты за обучение; пробные дни бесплатны.')}{onSettings && <> <button className="textbtn" type="button" onClick={onSettings}>{tr('Начислять так же')}</button></>}</>}
      {current && ' ' + tr('Прогноз: ребёнок приходит во все оставшиеся учебные дни месяца, новых оплат нет.')}</p>
  </section>;
}
