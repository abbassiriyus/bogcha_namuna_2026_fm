'use client';

import { ArrowUpRight, Download } from 'lucide-react';
import { useInterface } from '../lib/language';
import type { State } from '../lib/model';
import { BILLING_DAYS, usageRows, usageTotals, type ChildUsage } from '../lib/usage';

// Money of each child counted by the days the child came: a month is 25 days, the daily price is the tariff / 25.
// Shown on the dashboard (short) and in the reports (all children, with export).
export function UsagePanel({s, month, compact, onOpen, onChild, onExport}: {
  s: State; month: string; compact?: boolean;
  onOpen?: () => void; onChild?: (child: ChildUsage['child']) => void;
  onExport?: (headings: string[], rows: (string | number)[][]) => void;
}) {
  const {tr, money, short} = useInterface();
  const all = usageRows(s, month);
  const totals = usageTotals(all);
  // debts first, then the most money left
  const rows = [...all].sort((a, b) => (a.left < 0) !== (b.left < 0) ? (a.left < 0 ? -1 : 1) : a.left < 0 ? a.left - b.left : b.left - a.left);
  const shown = compact ? rows.slice(0, 6) : rows;
  const sum = (value: number) => <span className="nowrap">{money(Math.round(value))}<span className="unit">{tr(' сум')}</span></span>;
  const days = (n: number) => `${n} ${tr('дн.')}`;

  function exportRows() {
    onExport?.(['Ребёнок', 'Тариф, сум', 'Цена дня, сум', 'Пришёл за месяц, дней', 'Стоимость дней месяца, сум', 'Оплачено всего, сум',
      'Оплачено дней', 'Стоимость всех дней, сум', 'Остаток, сум', 'Остаток, дней', 'Долг, сум'],
      rows.map(r => [r.child.name, Math.max(0, r.child.fee - r.child.discount), Math.round(r.rate), r.monthDays, r.monthCost, r.paid,
        r.paidDays, r.cost, Math.max(0, r.left), r.leftDays, Math.max(0, -r.left)]));
  }

  return <section className="panel usage">
    <div className="panelhead">
      <div><h3>{tr('Расчёт по посещениям')}</h3><p>{tr('Месяц = 25 дней · цена дня = тариф / 25 · больше 25 дней — тариф из карточки')}</p></div>
      {compact && onOpen && <button className="textbtn" onClick={onOpen}>{tr('Все дети ')}<ArrowUpRight size={15}/></button>}
      {!compact && onExport && rows.length > 0 && <button onClick={exportRows}><Download size={16}/>{tr('CSV для Excel')}</button>}
    </div>
    <div className="usagemetrics">
      <div><span>{tr('Осталось денег у родителей')}</span><strong className="goodtext">{short(totals.left)}<small>{tr(' сум')}</small></strong><small>{totals.withMoney}{tr(' детей с остатком')}</small></div>
      <div><span>{tr('Долг по посещениям')}</span><strong className={totals.debt ? 'debttext' : ''}>{short(totals.debt)}<small>{tr(' сум')}</small></strong><small>{totals.inDebt}{tr(' детей с долгом')}</small></div>
      <div><span>{tr('Посещения за месяц')}</span><strong>{totals.monthDays}<small>{' ' + tr('дн.')}</small></strong><small>{tr('на сумму')} {short(totals.monthCost)} {tr('сум')}</small></div>
    </div>
    <div className="tablewrap">
      <table>
        <thead><tr>
          <th>{tr('Ребёнок')}</th><th>{tr('Цена дня')}</th><th>{tr('Пришёл за месяц')}</th>
          {!compact && <th>{tr('Стоимость дней месяца')}</th>}
          <th>{tr('Оплачено')}</th>{!compact && <th>{tr('Стоимость всех дней')}</th>}<th>{tr('Остаток / долг')}</th>
        </tr></thead>
        <tbody>{shown.map(r => <tr key={r.child.id}>
          <td>{onChild ? <button className="textbtn" type="button" onClick={() => onChild(r.child)}><strong>{r.child.name}</strong></button> : <strong>{r.child.name}</strong>}
            <small>{money(Math.max(0, r.child.fee - r.child.discount))} {tr(r.daily ? 'сум в день' : 'сум в месяц')}</small></td>
          <td>{sum(r.rate)}</td>
          <td>{days(r.monthDays)}{!r.daily && r.monthDays > BILLING_DAYS && <small>{tr('считается как тариф')}</small>}</td>
          {!compact && <td>{sum(r.monthCost)}</td>}
          <td>{sum(r.paid)}<small>{r.paidDays} {tr('дн. оплачено')}</small></td>
          {!compact && <td>{sum(r.cost)}</td>}
          <td>{r.left > 0
            ? <><span className="goodtext">{sum(r.left)}</span><small>{tr('осталось')} · {days(r.leftDays)}</small></>
            : r.left < 0 ? <><span className="debttext">{sum(-r.left)}</span><small>{tr('долг')}</small></>
            : <span className="muted">{tr('Оплачено')}</span>}</td>
        </tr>)}</tbody>
      </table>
      {!rows.length && <p className="muted hint">{tr('Нет детей с посещениями или оплатами.')}</p>}
    </div>
    {compact && rows.length > shown.length && <p className="muted hint">{tr('Показаны первые 6 детей: сначала долги, потом наибольшие остатки.')}</p>}
    <p className="muted hint">{tr('Это расчёт по фактическим дням и не меняет начисления. Учитываются оплаты за обучение; пробные дни бесплатны.')}</p>
  </section>;
}
