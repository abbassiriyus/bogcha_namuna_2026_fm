'use client';
// «Маржа»: every group day by day — what the children that came brought, what they ate, salaries, rent, utilities — and
// what is left (user 26.12). The sums come from lib/margin.ts; the page only shows them and writes nothing.
import {Fragment, useMemo, useState} from 'react';
import {ChevronDown, ChevronRight, Download, Printer} from 'lucide-react';
import {useInterface} from '../lib/language';
import type {State} from '../lib/model';
import {costOf, marginFacts, marginReport, profitOf, shareOf, NO_GROUP, type Cell} from '../lib/margin';

type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'prev' | 'own';
const presets: [Preset, string][] = [['today', 'Сегодня'], ['yesterday', 'Вчера'], ['week', 'Эта неделя'], ['month', 'Этот месяц'], ['prev', 'Прошлый месяц']];
const shift = (date: string, days: number) => new Date(Date.parse(date + 'T12:00:00Z') + days * 86400e3).toISOString().slice(0, 10);
const weekdays = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
function periodOf(preset: Preset, today: string): [string, string] {
  if (preset === 'yesterday') return [shift(today, -1), shift(today, -1)];
  if (preset === 'week') return [shift(today, -((new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7)), today];
  if (preset === 'month') return [today.slice(0, 8) + '01', today];
  if (preset === 'prev') { const end = shift(today.slice(0, 8) + '01', -1); return [end.slice(0, 8) + '01', end]; }
  return [today, today];
}
// how an expense of each kind reaches a group — said beside its sum
const shared = (kind: string) => kind === 'Продукты' || kind === 'Хозтовары' ? 'По детям, которые были в саду в этот день'
  : kind === 'Зарплата' ? 'Воспитатель — своей группе, остальные сотрудники — на все группы по числу детей'
  : 'Поровну на рабочие дни месяца, между группами — по числу детей';

const fixedKinds = ['Продукты', 'Хозтовары', 'Зарплата'];

/** `onSkip` — only for the owner: which kinds of expenses are left out of the margin (dividends and the like). */
export function MarginPage({s, today, onExport, onSkip}: {s: State; today: string; onExport: (name: string, rows: (string | number)[][]) => void; onSkip?: (kinds: string[]) => void}) {
  const {tr, money, short} = useInterface();
  const [preset, setPreset] = useState<Preset>('month');
  const [[from, to], setPeriod] = useState<[string, string]>(() => periodOf('month', today));
  const [group, setGroup] = useState('all');
  const [open, setOpen] = useState('');
  const facts = useMemo(() => s.margin ?? marginFacts(s), [s]);
  const r = useMemo(() => marginReport(facts, from, to, group), [facts, from, to, group]);
  const whole = useMemo(() => group === 'all' ? r : marginReport(facts, from, to), [facts, from, to, group, r]);
  const pick = (p: Preset) => { setPreset(p); setPeriod(periodOf(p, today)); setOpen(''); };
  const own = (a: string, b: string) => { if (!a || !b) return; setPreset('own'); setPeriod(a <= b ? [a, b] : [b, a]); setOpen(''); };

  const name = (id: string, text: string) => id === NO_GROUP ? tr('Без группы') : tr(text);
  const sum = (v: number) => Math.abs(v) < 0.5 ? <span className="muted">—</span> : <span className="nowrap">{money(Math.round(v))}</span>;
  const profit = (c: Cell) => { const v = profitOf(c); return Math.abs(v) < 0.5 ? <span className="muted">—</span> : <strong className={'nowrap ' + (v < 0 ? 'mg-bad' : 'mg-good')}>{v < 0 ? '−' : ''}{money(Math.round(Math.abs(v)))}</strong>; };
  const share = (c: Cell) => { const v = shareOf(c); return v === null ? <span className="muted">—</span> : <span className={'mg-share ' + (v < 0 ? 'bad' : '')}><i style={{width: Math.min(100, Math.abs(v)) + '%'}}/><b>{String(v).replace('.', ',')}%</b></span>; };
  const kids = (c: Cell) => <>{c.kids}{c.eat > c.kids && <small className="mg-trial" title={tr('Пробные дни: ребёнок ел, оплаты нет')}> +{c.eat - c.kids}</small>}</>;
  const day = (date: string) => <>{date.slice(8)}.{date.slice(5, 7)} <small>{tr(weekdays[new Date(date + 'T12:00:00Z').getUTCDay()]).toLowerCase()}</small></>;
  const cells = (c: Cell) => <><td className="num">{kids(c)}</td><td className="num mg-in">{sum(c.income)}</td><td className="num">{sum(c.food)}</td><td className="num">{sum(c.house)}</td><td className="num">{sum(c.pay)}</td><td className="num">{sum(c.other)}</td><td className="num mg-cost">{sum(costOf(c))}</td><td className="num">{profit(c)}</td><td>{share(c)}</td></>;
  const heads = <><th className="num">{tr('Дето-дни')}</th><th className="num">{tr('Доход по посещениям')}</th><th className="num">{tr('Питание')}</th><th className="num">{tr('Хозтовары')}</th><th className="num">{tr('Зарплата')}</th><th className="num">{tr('Прочие расходы')}</th><th className="num">{tr('Расходы всего')}</th><th className="num">{tr('Маржа')}</th><th>{tr('Маржа, %')}</th></>;
  const days = r.days.filter(d => d.total.eat > 0 || Math.abs(d.total.income) > 0.5 || costOf(d.total) > 0.5 || Math.abs(d.total.paid) > 0.5).reverse();
  const oneDay = from === to, empty = !days.length;
  const perChild = r.total.eat > 0 ? profitOf(r.total) / r.total.eat : 0, total = profitOf(r.total), cost = costOf(r.total);
  const monthName = (m: string) => m.slice(5) + '.' + m.slice(0, 4);
  const counted = (kind: string, on: boolean) => <input type="checkbox" checked={on} disabled={!onSkip} aria-label={tr('Входит в маржу') + ': ' + tr(kind)} onChange={() => onSkip?.(on ? [...facts.skip, kind] : facts.skip.filter(k => k !== kind))}/>;

  function exportRows() {
    const head = ['Дата', 'Группа', 'Дето-дни', 'Доход по посещениям, сум', 'Оплачено в кассу, сум', 'Питание, сум', 'Хозтовары, сум', 'Зарплата, сум', 'Прочие расходы, сум', 'Расходы всего, сум', 'Маржа, сум', 'Маржа, %'].map(tr);
    const line = (date: string, group: string, c: Cell) => [date, group, c.kids, Math.round(c.income), Math.round(c.paid), Math.round(c.food), Math.round(c.house), Math.round(c.pay), Math.round(c.other), Math.round(costOf(c)), Math.round(profitOf(c)), shareOf(c) ?? ''];
    const rows = [...days].reverse().flatMap(d => r.groups.filter(g => d.groups[g.id]).map(g => line(d.date, name(g.id, g.name), d.groups[g.id])));
    onExport(`marja-${from}_${to}.csv`, [head, ...rows, ...r.groups.map(g => line(tr('Итого'), name(g.id, g.name), g.cell)), line(tr('Итого'), tr('Все группы'), r.total)]);
  }

  return <div className="margin">
    <div className="pagehead"><div><h1>{tr('Маржа')}</h1><p>{tr('Каждая группа по дням: сколько принесли дети, которые пришли, что они съели, зарплата, аренда и коммунальные — и что осталось.')}</p></div>
      <div className="actions"><button onClick={() => window.print()}><Printer size={16}/>{tr('Печать / PDF')}</button><button onClick={exportRows} disabled={empty}><Download size={16}/>{tr('CSV для Excel')}</button></div></div>

    <section className="panel mg-filter">
      <div className="toolbar">
        <div className="tabs">{presets.map(([id, text]) => <button key={id} className={preset === id ? 'active' : ''} onClick={() => pick(id)}>{tr(text)}</button>)}</div>
        <label className="inline">{tr('с')}<input type="date" value={from} max={today} onChange={e => own(e.target.value, to)}/></label>
        <label className="inline">{tr('по')}<input type="date" value={to} max={today} onChange={e => own(from, e.target.value)}/></label>
        <select aria-label={tr('Группа')} value={group} onChange={e => setGroup(e.target.value)}><option value="all">{tr('Все группы')}</option>{facts.groups.map(g => <option key={g.id} value={g.id}>{tr(g.name)}</option>)}</select>
      </div>
    </section>

    <div className="mg-tiles">
      <div><span>{tr('Доход по посещениям')}</span><strong>{short(Math.round(r.total.income))}<small>{tr(' сум')}</small></strong><small>{r.total.kids} {tr('дето-дней')}{r.total.eat > r.total.kids ? ' · ' + tr('пробных') + ' ' + (r.total.eat - r.total.kids) : ''}</small></div>
      <div><span>{tr('Расходы всего')}</span><strong>{short(Math.round(cost))}<small>{tr(' сум')}</small></strong><small>{tr('питание')} {short(Math.round(r.total.food))} · {tr('зарплата')} {short(Math.round(r.total.pay))}</small></div>
      <div className={total < 0 ? 'bad' : 'good'}><span>{tr('Маржа')}</span><strong>{total < 0 ? '−' : ''}{short(Math.round(Math.abs(total)))}<small>{tr(' сум')}</small></strong><small>{shareOf(r.total) === null ? tr('дохода нет') : String(shareOf(r.total)).replace('.', ',') + '% ' + tr('от дохода')}</small></div>
      <div className={perChild < 0 ? 'bad' : ''}><span>{tr('Маржа на ребёнка в день')}</span><strong>{perChild < 0 ? '−' : ''}{money(Math.round(Math.abs(perChild)))}<small>{tr(' сум')}</small></strong><small>{tr('расход на ребёнка в день')}: {money(r.total.eat > 0 ? Math.round(cost / r.total.eat) : 0)}</small></div>
      <div><span>{tr('Оплачено в кассу за период')}</span><strong>{short(Math.round(r.total.paid))}<small>{tr(' сум')}</small></strong><small>{tr('деньги родителей; в маржу не входят')}</small></div>
    </div>

    {empty ? <section className="panel"><p className="mg-empty">{tr('За этот период нет ни посещений, ни расходов.')}</p></section> : <>
    <section className="panel">
      <div className="panelhead"><div><h3>{oneDay ? tr('Группы за день') : tr('Группы за период')}</h3><p>{tr('Нажмите на группу, чтобы смотреть только её.')}</p></div></div>
      <div className="tablewrap"><table className="mg-table nonum"><thead><tr><th>{tr('Группа')}</th>{heads}</tr></thead>
        <tbody>{whole.groups.map(g => <tr key={g.id} className={'click' + (group === g.id ? ' chosen' : '') + (group !== 'all' && group !== g.id ? ' dim' : '')} onClick={() => g.id !== NO_GROUP && setGroup(group === g.id ? 'all' : g.id)}><td><strong>{name(g.id, g.name)}</strong></td>{cells(g.cell)}</tr>)}</tbody>
        <tfoot><tr><td>{tr('Итого')}</td>{cells(whole.total)}</tr></tfoot></table></div>
    </section>

    <section className="panel">
      <div className="panelhead"><div><h3>{tr('По дням')}{group !== 'all' && ' · ' + name(group, r.groups[0]?.name ?? '')}</h3><p>{tr('Нажмите на день: группы за этот день и что было израсходовано со склада.')}</p></div></div>
      <div className="tablewrap"><table className="mg-table nonum"><thead><tr><th>{tr('Дата')}</th>{heads}</tr></thead>
        <tbody>{days.map(d => { const shown = open === d.date || oneDay; return <Fragment key={d.date}>
          <tr className={'click' + (shown ? ' chosen' : '')} onClick={() => setOpen(open === d.date ? '' : d.date)}><td className="mg-day">{shown ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}{day(d.date)}{!d.working && <em>{tr('выходной')}</em>}</td>{cells(d.total)}</tr>
          {shown && <tr className="mg-detail"><td colSpan={10}><div className="mg-open">
            {group === 'all' && !oneDay && <table className="mg-table nonum inner"><thead><tr><th>{tr('Группа')}</th>{heads}</tr></thead><tbody>{r.groups.filter(g => d.groups[g.id] && (d.groups[g.id].eat > 0 || costOf(d.groups[g.id]) > 0.5)).map(g => <tr key={g.id}><td><strong>{name(g.id, g.name)}</strong></td>{cells(d.groups[g.id])}</tr>)}</tbody></table>}
            <div className="mg-eaten"><h4>{tr('Израсходовано со склада в этот день')}{group !== 'all' && ' · ' + tr('весь сад')}</h4>
              {d.eaten.length ? <ul>{d.eaten.map(e => <li key={e.store + e.name}><span>{e.name}</span><b>{money(Math.round(e.qty * 1000) / 1000)} {tr(e.unit)}</b><i>{money(Math.round(e.sum))}{tr(' сум')}</i></li>)}</ul> : <p className="muted">{tr('Списаний со склада за этот день нет.')}</p>}
              {d.eaten.length > 0 && d.total.eat > 0 && <p className="mg-per">{tr('На одного ребёнка')}: <b>{money(Math.round(d.eaten.reduce((a, e) => a + e.sum, 0) / Object.values(whole.days.find(x => x.date === d.date)?.groups ?? {}).reduce((a, c) => a + c.eat, 0) || 0))}</b>{tr(' сум')}</p>}
              {Math.abs(d.total.paid) > 0.5 && <p className="mg-per">{tr('Оплачено в кассу в этот день')}: <b>{money(Math.round(d.total.paid))}</b>{tr(' сум')}</p>}
            </div></div></td></tr>}
        </Fragment>; })}</tbody>
        <tfoot><tr><td>{tr('Итого')}</td>{cells(r.total)}</tr></tfoot></table></div>
    </section>

    <section className="panel">
      <div className="panelhead"><div><h3>{tr('Расходы периода')}</h3><p>{tr('Доля каждого месяца, которая приходится на дни периода.')}{onSkip ? ' ' + tr('Снимите галочку у того, что не является расходом сада (дивиденды владельца).') : ''}</p></div></div>
      <div className="tablewrap"><table className="mg-table nonum"><thead><tr><th>{tr('Вид расхода')}</th><th className="num">{tr('Сумма')}</th><th>{tr('Доля расходов')}</th><th>{tr('Входит в маржу')}</th><th>{tr('Как делится между группами')}</th></tr></thead>
        <tbody>{r.kinds.map(k => <tr key={k.kind}><td><strong>{tr(k.kind)}</strong></td><td className="num">{sum(k.sum)}</td><td><span className="mg-share plain"><i style={{width: (cost > 0 ? Math.min(100, k.sum / cost * 100) : 0) + '%'}}/><b>{cost > 0 ? Math.round(k.sum / cost * 100) : 0}%</b></span></td><td className="mg-tick">{fixedKinds.includes(k.kind) ? <span className="muted">{tr('всегда')}</span> : counted(k.kind, true)}</td><td className="mg-how">{tr(shared(k.kind))}</td></tr>)}
          {r.skipped.map(k => <tr key={'skip' + k.kind} className="mg-skipped"><td><strong>{tr(k.kind)}</strong></td><td className="num">{sum(k.sum)}</td><td/><td className="mg-tick">{counted(k.kind, false)}</td><td className="mg-how">{tr('Не расход сада: в маржу не входит')}</td></tr>)}</tbody>
        <tfoot><tr><td>{tr('Итого')}</td><td className="num">{sum(cost)}</td><td/><td/><td/></tr></tfoot></table></div>
    </section>

    {r.eaten.length > 0 && <section className="panel">
      <div className="panelhead"><div><h3>{tr('Израсходовано со склада за период')}</h3><p>{tr('Списания со склада продуктов и хозяйственного склада.')}</p></div></div>
      <div className="tablewrap"><table className="mg-table nonum"><thead><tr><th>{tr('Наименование')}</th><th>{tr('Склад')}</th><th className="num">{tr('Количество')}</th><th className="num">{tr('Сумма')}</th></tr></thead>
        <tbody>{r.eaten.map(e => <tr key={e.store + e.name}><td><strong>{e.name}</strong></td><td>{tr(e.store === 'food' ? 'Продукты' : 'Хозтовары')}</td><td className="num">{money(Math.round(e.qty * 1000) / 1000)} {tr(e.unit)}</td><td className="num">{sum(e.sum)}</td></tr>)}</tbody></table></div>
    </section>}
    </>}

    <section className="panel mg-rules">
      <h3>{tr('Как считается')}</h3>
      <ul>
        <li><b>{tr('Доход')}</b> — {tr('цена дня каждого ребёнка, который пришёл: плата за сад со скидкой, делённая на дни месяца. Пробный день дохода не даёт.')}</li>
        <li><b>{tr('Питание и хозтовары')}</b> — {tr('то, что списано со склада в этот день, делится между группами по детям, которые были в саду.')}</li>
        <li><b>{tr('Зарплата')}</b> — {tr('за месяц, поровну на рабочие дни; воспитатель — своей группе, остальные сотрудники — на все группы.')}</li>
        <li><b>{tr('Аренда, коммунальные, интернет и другие расходы')}</b> — {tr('из раздела «Расходы и касса», поровну на рабочие дни месяца и между группами по числу детей.')}</li>
        <li><b>{tr('Не входит в маржу')}</b> — {tr('деньги, которые не являются расходом сада (дивиденды владельца): владелец отмечает это галочкой в «Расходах периода».')}</li>
        <li>{tr('Это только расчёт: в кассу, на склад и в расходы отсюда ничего не записывается.')}</li>
      </ul>
      {!empty && r.notes.some(n => n.boughtFood || n.boughtHouse || n.paySource === 'plan' || n.paySource === 'paid' || n.paySource === 'none') && <div className="mg-notes">{r.notes.map(n => <Fragment key={n.month}>
        {n.boughtFood && <p>{monthName(n.month)}: {tr('продукты со склада не списывались — питание взято по закупкам месяца (расход «Продукты»). Чтобы видеть расход по дням, списывайте продукты со склада каждый день.')}</p>}
        {n.boughtHouse && <p>{monthName(n.month)}: {tr('хозтовары со склада не списывались — взяты закупки месяца (расход «Хозтовары»).')}</p>}
        {n.paySource === 'plan' && <p>{monthName(n.month)}: {tr('зарплата за месяц ещё не начислена — взяты оклады из карточек сотрудников.')}</p>}
        {n.paySource === 'paid' && <p>{monthName(n.month)}: {tr('зарплата не начислена — взяты выплаты сотрудникам за месяц.')}</p>}
        {n.paySource === 'none' && <p>{monthName(n.month)}: {tr('зарплата не указана: нет ни начислений, ни окладов в карточках сотрудников.')}</p>}
      </Fragment>)}</div>}
    </section>
  </div>;
}
