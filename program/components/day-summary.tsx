'use client';
// «Kun yakuni» on «Оплата и начисления» (the user, 18.12: «to'lovlar hisob-kitoblar oynasida bir kunlikni bitta bitta qilib
// olayapti — u yerda bugun qancha tushum bo'ldi, qancha rasxod bo'ldi, kim rasxod qildi, nimaga — shunday hisob-kitoblar
// ko'rinishi kerak»): the day's money at a glance — what came in and by which payment type, what went out, who spent it and
// on what, and what is left. The same lines as «Касса» (lib/cash-sheet cashLines): payments in; expenses, salaries paid,
// refunds out; cancelled lines left out.
import {useMemo, useState} from 'react';
import {ArrowDownLeft, ArrowUpRight, CalendarDays, Wallet} from 'lucide-react';
import {useInterface} from '../lib/language';
import {paymentMethodLabel, type Row, type State} from '../lib/model';
import {addDays, cashFlow, cashLines, type FlowLine} from '../lib/cash-sheet';
import {takerName, takerOf} from './cash';

const kindName: Record<string, string> = {payment: 'Оплата', refund: 'Возврат', expense: 'Расход', salarypay: 'Выплата зарплаты'};

export function DaySummary({s, today, onCash}: {s: State; today: string; onCash?: () => void}) {
  const {tr, money, language} = useInterface();
  const [day, setDay] = useState(today);
  const lines = useMemo(() => cashLines(s, day, day).map((l): FlowLine => ({...l, taker: takerOf(s, l)})), [s, day]);
  const flow = cashFlow(lines).total;
  const ins = lines.filter(l => l.dir === 'in'), outs = lines.filter(l => l.dir === 'out');
  const methodsIn = Object.entries(flow.inBy).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
  const label = (m: string) => paymentMethodLabel(m, language) || tr('Тип не указан');
  const child = (id: unknown) => s.children.find(c => c.id === id)?.name;
  const staff = (id: unknown) => s.staff.find(x => x.id === id)?.name;
  // who spent: the employee who recorded the line; what for: the kind of expense and its note (a salary — whose)
  const what = (l: Row) => [l.type === 'expense' ? (l.category ? tr(String(l.category)) : tr('Расход')) : tr(kindName[String(l.type)] ?? String(l.type)),
    l.type === 'salarypay' ? staff(l.staffId) : l.type === 'refund' ? child(l.childId) : '', l.note ? String(l.note) : ''].filter(Boolean).join(' · ');
  // the same day spent by person: who took out how much
  const byPerson = [...outs.reduce((m, l) => m.set(String(l.taker), (m.get(String(l.taker)) ?? 0) + Number(l.amount || 0)), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const dmy = (d: string) => d.split('-').reverse().join('.');
  return <section className="panel daysum">
    <div className="panelhead">
      <div><h3><Wallet size={17}/> {tr('Итоги дня')}</h3><p>{day === today ? tr('Сегодня') : dmy(day)} · {tr('приход, расход и кто на что потратил')}</p></div>
      <div className="daysum-pick">
        <button type="button" className={'chip' + (day === addDays(today, -1) ? ' active' : '')} onClick={() => setDay(addDays(today, -1))}>{tr('Вчера')}</button>
        <button type="button" className={'chip' + (day === today ? ' active' : '')} onClick={() => setDay(today)}>{tr('Сегодня')}</button>
        <label className="inline"><CalendarDays size={15}/><input type="date" value={day} max={today} aria-label={tr('День')} onChange={e => e.target.value && setDay(e.target.value)}/></label>
        {onCash && <button type="button" className="textbtn" onClick={onCash}>{tr('Касса за период')}<ArrowUpRight size={14}/></button>}
      </div>
    </div>
    <div className="metricrow daysum-metrics">
      <div><span><ArrowDownLeft size={14}/> {tr('Приход')}</span><strong className="goodtext">{money(flow.in)} <small>{tr('сум')}</small></strong><small>{ins.length} {tr('оплат')}{methodsIn.length ? ' · ' + methodsIn.map(([m, v]) => label(m) + ' ' + money(v)).join(' · ') : ''}</small></div>
      <div><span><ArrowUpRight size={14}/> {tr('Расход')}</span><strong className="debttext">{money(flow.out)} <small>{tr('сум')}</small></strong><small>{outs.length} {tr('операций')}{byPerson.length ? ' · ' + byPerson.map(([p, v]) => tr(takerName(s, p)) + ' ' + money(v)).join(' · ') : ''}</small></div>
      <div><span>{tr('Остаток за день')}</span><strong>{money(flow.in - flow.out)} <small>{tr('сум')}</small></strong><small>{tr('приход минус расход')}</small></div>
    </div>
    {outs.length > 0 ? <div className="tablewrap"><table className="daysum-out"><thead><tr>
      <th>{tr('Кто потратил')}</th><th>{tr('На что')}</th><th>{tr('Тип оплаты')}</th><th>{tr('Сумма, сум')}</th>
    </tr></thead><tbody>{outs.map(l => <tr key={String(l.id)}>
      <td><strong>{tr(takerName(s, String(l.taker)))}</strong></td>
      <td>{what(l)}</td>
      <td>{label(String(l.method ?? ''))}</td>
      <td className="numeric debttext"><strong>{money(Number(l.amount || 0))}</strong></td>
    </tr>)}<tr className="totalrow"><td>{tr('Итого')}</td><td>{outs.length} {tr('операций')}</td><td></td><td className="numeric">{money(flow.out)}</td></tr></tbody></table></div>
      : <p className="empty muted">{tr('В этот день расходов нет')}</p>}
  </section>;
}
