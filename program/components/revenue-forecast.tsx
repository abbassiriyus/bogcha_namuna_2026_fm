'use client';
// «Tushum tahlili va prognoz» on the owner's reports page: plain sentences first, four numbers, then three charts
// (months with this and next month's forecast; this month against last month day by day; change in % month to month)
// and the table of the same numbers. Charts are plain SVG (no library) so they work in old browsers too.
import {useId, useMemo, useState, type ReactNode} from 'react';
import {TrendingDown, TrendingUp} from 'lucide-react';
import {useInterface} from '../lib/language';
import type {State} from '../lib/model';
import {monthToDate, monthlyRevenue, nextMonth, revenueForecast, type MonthStat} from '../lib/forecast';

const SHORT = {ru: ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'], uz: ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek']};
const FULL = {ru: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'], uz: ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']};
type Tip = {x: number; y: number; w: number; body: ReactNode} | null;

// Round numbers for the value axis: 0, step, 2·step, … with step 1, 2 or 5 × 10^k.
function niceTicks(max: number, count = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / count, pow = Math.pow(10, Math.floor(Math.log10(raw))), unit = [1, 2, 5, 10].find(u => u * pow >= raw)! * pow;
  const out: number[] = [];
  for (let v = 0; v <= max + unit * 0.001; v += unit) out.push(v);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + unit);
  return out;
}
// a bar with its data end rounded (4px) and its base square on the baseline
function barPath(x: number, y: number, w: number, h: number, up = true) {
  const r = Math.min(4, w / 2, Math.abs(h));
  if (h <= 0) return '';
  return up
    ? `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
    : `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`;
}

export function RevenueForecast({s, today}: {s: State; today: string}) {
  const {tr, money, language} = useInterface();
  const lang = language === 'uz' ? 'uz' : 'ru';
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const months = useMemo(() => monthlyRevenue(s, today, 12), [s, today]);
  const mtd = useMemo(() => monthToDate(s, today), [s, today]);
  const f = useMemo(() => revenueForecast(s, today), [s, today]);
  const [tip, setTip] = useState<{chart: string; tip: Tip}>({chart: '', tip: null});

  const monthShort = (m: string) => SHORT[lang][Number(m.slice(5)) - 1] + ' ' + m.slice(2, 4);
  const monthFull = (m: string) => FULL[lang][Number(m.slice(5)) - 1] + ' ' + m.slice(0, 4);
  const short = (n: number) => {
    const a = Math.abs(n), sign = n < 0 ? '−' : '';
    if (a >= 1e9) return sign + (a / 1e9).toFixed(1).replace('.', ',') + ' ' + tr('млрд');
    if (a >= 1e6) return sign + (a / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + ' ' + tr('млн');
    if (a >= 1e3) return sign + Math.round(a / 1e3) + ' ' + tr('тыс.');
    return sign + Math.round(a);
  };
  const pct = (p: number | null) => p === null ? '—' : (p > 0 ? '+' : p < 0 ? '−' : '') + String(Math.abs(p)).replace('.', ',') + '%';
  const sum = (n: number) => money(n) + ' ' + tr('сум');
  const next = nextMonth(mtd.month);
  const dmy = (d: string) => d.split('-').reverse().join('.');
  const fill = (text: string, values: Record<string, string>) => Object.entries(values).reduce((t, [k, v]) => t.split('{' + k + '}').join(v), tr(text));
  const show = (chart: string, e: React.MouseEvent, body: ReactNode) => {
    const box = (e.currentTarget as Element).closest('.fcchart')!.getBoundingClientRect();
    setTip({chart, tip: {x: e.clientX - box.left, y: e.clientY - box.top, w: box.width, body}});
  };
  const hide = () => setTip({chart: '', tip: null});
  const tipFor = (chart: string) => tip.chart === chart && tip.tip
    ? <div className="fctip" style={tip.tip.x > tip.tip.w * 0.55 ? {right: tip.tip.w - tip.tip.x + 14, top: tip.tip.y + 10} : {left: tip.tip.x + 14, top: tip.tip.y + 10}}>{tip.tip.body}</div> : null;

  // ---- plain sentences ----
  const say: string[] = [];
  say.push(mtd.change === null
    ? fill('С начала месяца по {d} поступило {a}. В прошлом месяце за эти дни поступлений не было.', {d: dmy(today), a: sum(mtd.now)})
    : fill('С начала месяца по {d} поступило {a}: это {p} к тем же дням прошлого месяца ({b}).', {d: dmy(today), a: sum(mtd.now), p: pct(mtd.change), b: sum(mtd.before)}));
  say.push(fill('За дни этого месяца родителям осталось внести около {due}. Ожидаемый итог месяца — {likely} ({p} к прошлому месяцу).', {due: sum(f.thisDue), likely: sum(f.thisLikely), p: pct(f.thisChange)}));
  if (f.oldDebts > 0) say.push(fill('Долги прошлых месяцев — {old}: в ожидаемый итог они не включены, каждое погашение долга добавится сверху.', {old: sum(f.oldDebts)}));
  say.push(fill('Прогноз на {m}: около {n} ({p} к этому месяцу).', {m: monthFull(next), n: sum(f.nextLikely), p: pct(f.nextChange)}));
  if (f.trend !== null) say.push(fill('За последние месяцы поступления менялись в среднем на {p} в месяц.', {p: pct(f.trend)}));
  if (f.rateMonths < 2) say.push(fill('Истории пока мало ({k} мес.): прогноз станет точнее после 2–3 месяцев работы в программе.', {k: String(f.rateMonths)}));

  // ---- chart 1: months ----
  const W = 760, H = 270, L = 58, R = 14, T = 26, B = 32;
  type Col = {month: string; kind: 'past' | 'now' | 'next'; paid: number; plan: number; stat?: MonthStat};
  const cols: Col[] = [...months.map((m): Col => m.current ? {month: m.month, kind: 'now', paid: m.received, plan: Math.max(m.received, f.thisLikely), stat: m} : {month: m.month, kind: 'past', paid: m.received, plan: m.received, stat: m}),
    {month: next, kind: 'next', paid: 0, plan: f.nextLikely}];
  const top = Math.max(1, ...cols.map(c => Math.max(c.plan, c.stat && c.kind === 'past' ? c.stat.charged : 0)));
  const ticks = niceTicks(top), yMax = ticks[ticks.length - 1];
  const band = (W - L - R) / cols.length, bw = Math.min(34, band * 0.56);
  const y = (v: number) => T + (H - T - B) * (1 - Math.max(0, v) / yMax);
  const cx = (i: number) => L + band * i + band / 2;
  const chargedPts = cols.map((c, i) => c.kind === 'past' && c.stat && c.stat.charged > 0 ? [cx(i), y(c.stat.charged)] as const : null);
  const lastPast = cols.map(c => c.kind).lastIndexOf('past');
  const labelled = new Set([lastPast, cols.length - 2, cols.length - 1]);
  const monthsChart = <div className="fcchart">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr('Поступления по месяцам и прогноз')} onMouseLeave={hide}>
      <defs><pattern id={'h' + uid} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="6" height="6" fill="#d9e9fc"/><line x1="0" y1="0" x2="0" y2="6" stroke="#257de0" strokeWidth="2"/></pattern></defs>
      {ticks.map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="fcgrid"/><text x={L - 8} y={y(v) + 4} className="fcaxis" textAnchor="end">{v ? short(v) : '0'}</text></g>)}
      {cols.map((c, i) => {
        const x = cx(i) - bw / 2, base = y(0), solidTop = y(c.paid), planTop = y(c.plan);
        const gap = c.kind === 'now' && c.paid > 0 && c.plan > c.paid ? 2 : 0;
        return <g key={c.month} onMouseMove={e => show('m', e, <>
            <strong>{monthFull(c.month)}{c.kind === 'now' ? ' · ' + tr('идёт') : c.kind === 'next' ? ' · ' + tr('прогноз') : ''}</strong>
            {c.kind !== 'next' && <span>{tr(c.kind === 'now' ? 'Поступило до сегодня' : 'Поступило')}: <b>{sum(c.paid)}</b></span>}
            {c.kind === 'now' && <span>{tr('Ожидается за месяц')}: <b>{sum(f.thisLikely)}</b></span>}
            {c.kind === 'now' && <span>{tr('Если оплатят все')}: <b>{sum(f.thisPossible)}</b></span>}
            {c.kind === 'next' && <span>{tr('Ожидается')}: <b>{sum(f.nextLikely)}</b></span>}
            {c.kind === 'next' && <span>{tr('Если оплатят все')}: <b>{sum(f.nextPossible)}</b></span>}
            {c.stat && c.kind === 'past' && <span>{tr('Начислено')}: <b>{sum(c.stat.charged)}</b></span>}
            {c.stat && c.kind === 'past' && c.stat.collected !== null && <span>{tr('Оплачено от начислений')}: <b>{String(c.stat.collected).replace('.', ',')}%</b></span>}
            {c.stat && c.kind === 'past' && <span>{tr('К прошлому месяцу')}: <b>{pct(c.stat.change)}</b></span>}
          </>)}>
          <rect x={cx(i) - band / 2} y={T} width={band} height={H - T - B} fill="transparent"/>
          {c.kind !== 'next' && <path d={barPath(x, solidTop, bw, base - solidTop)} className="fcbar"/>}
          {c.plan > c.paid && <path d={barPath(x, planTop, bw, (c.kind === 'next' ? base : solidTop - gap) - planTop)} fill={`url(#h${uid})`} className="fcplan"/>}
          {labelled.has(i) && c.plan > 0 && <text x={cx(i)} y={Math.min(planTop - 7, chargedPts[i] ? chargedPts[i]![1] - 10 : Infinity)} className="fclabel" textAnchor="middle">{short(c.plan)}</text>}
          <text x={cx(i)} y={H - 12} className={'fcaxis' + (c.kind !== 'past' ? ' strong' : '')} textAnchor="middle">{monthShort(c.month)}</text>
        </g>;
      })}
      <polyline points={chargedPts.filter(Boolean).map(p => p!.join(',')).join(' ')} className="fcline2" fill="none" pointerEvents="none"/>
      {chargedPts.map((p, i) => p && <circle key={i} cx={p[0]} cy={p[1]} r="4" className="fcdot2" pointerEvents="none"/>)}
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} className="fcbase"/>
    </svg>{tipFor('m')}</div>;

  // ---- chart 2: this month against last month, running totals by day ----
  const W2 = 520, H2 = 240, L2 = 54, R2 = 66, T2 = 16, B2 = 28;
  const lastDay = mtd.thisDays.length, dayMax = Math.max(lastDay, mtd.lastDaysRun.length);
  const run2Top = Math.max(1, f.thisLikely, ...mtd.lastDaysRun.map(v => v ?? 0));
  const ticks2 = niceTicks(run2Top), y2Max = ticks2[ticks2.length - 1];
  const x2 = (d: number) => L2 + (W2 - L2 - R2) * (d - 1) / Math.max(1, dayMax - 1);
  const y2 = (v: number) => T2 + (H2 - T2 - B2) * (1 - v / y2Max);
  const line = (vals: (number | null)[]) => vals.map((v, i) => v === null ? null : x2(i + 1) + ',' + y2(v)).filter(Boolean).join(' ');
  const [hoverDay, setHoverDay] = useState<number | null>(null);
  const cumChart = <div className="fcchart">
    <svg viewBox={`0 0 ${W2} ${H2}`} role="img" aria-label={tr('Этот и прошлый месяц по дням')} onMouseLeave={() => { hide(); setHoverDay(null); }}
      onMouseMove={e => {
        const svg = e.currentTarget, box = svg.getBoundingClientRect(), px = (e.clientX - box.left) / box.width * W2;
        const d = Math.max(1, Math.min(dayMax, Math.round((px - L2) / (W2 - L2 - R2) * (dayMax - 1) + 1)));
        setHoverDay(d);
        const a = d <= lastDay ? mtd.thisDays[d - 1] : null, b = d <= mtd.lastDaysRun.length ? mtd.lastDaysRun[d - 1] : null;
        show('c', e, <><strong>{d}-{tr('е число')}</strong>
          <span><i className="fckey k1"/>{tr('Этот месяц')}: <b>{a === null ? '—' : sum(a)}</b></span>
          <span><i className="fckey k2"/>{tr('Прошлый месяц')}: <b>{b === null ? '—' : sum(b)}</b></span></>);
      }}>
      {ticks2.map(v => <g key={v}><line x1={L2} x2={W2 - R2} y1={y2(v)} y2={y2(v)} className="fcgrid"/><text x={L2 - 8} y={y2(v) + 4} className="fcaxis" textAnchor="end">{v ? short(v) : '0'}</text></g>)}
      {[1, 10, 20, dayMax].map(d => <text key={d} x={x2(d)} y={H2 - 9} className="fcaxis" textAnchor="middle">{d}</text>)}
      <polyline points={line(mtd.lastDaysRun)} className="fcline2" fill="none"/>
      <polyline points={line(mtd.thisDays)} className="fcline1" fill="none"/>
      {mtd.day < lastDay && <line x1={x2(mtd.day)} y1={y2(mtd.now)} x2={x2(lastDay)} y2={y2(f.thisLikely)} className="fcline1 fcfuture"/>}
      <circle cx={x2(mtd.day)} cy={y2(mtd.now)} r="4.5" className="fcdot1"/>
      <text x={x2(lastDay) + 6} y={y2(f.thisLikely) + 4} className="fclabel">{tr('Этот')}</text>
      <text x={x2(mtd.lastDaysRun.length) + 6} y={y2(mtd.lastWhole) + (Math.abs(y2(mtd.lastWhole) - y2(f.thisLikely)) < 14 ? 16 : 4)} className="fclabel muted">{tr('Прошлый')}</text>
      {hoverDay && <line x1={x2(hoverDay)} x2={x2(hoverDay)} y1={T2} y2={H2 - B2} className="fccross"/>}
      <line x1={L2} x2={W2 - R2} y1={y2(0)} y2={y2(0)} className="fcbase"/>
    </svg>{tipFor('c')}</div>;

  // ---- chart 3: change in % month to month (diverging from 0) ----
  type Ch = {month: string; value: number; kind: 'past' | 'now' | 'next'};
  const changes: Ch[] = [...months.filter(m => !m.current && m.change !== null).map((m): Ch => ({month: m.month, value: m.change as number, kind: 'past'})),
    ...(f.thisChange !== null ? [{month: mtd.month, value: f.thisChange, kind: 'now' as const}] : []),
    ...(f.nextChange !== null ? [{month: next, value: f.nextChange, kind: 'next' as const}] : [])];
  const W3 = 520, H3 = 240, L3 = 46, R3 = 10, T3 = 18, B3 = 28;
  const span = Math.max(10, ...changes.map(c => Math.abs(c.value)));
  const step = niceTicks(span, 2), lim = step[step.length - 1];
  const y3 = (v: number) => T3 + (H3 - T3 - B3) * (lim - v) / (2 * lim);
  const band3 = (W3 - L3 - R3) / Math.max(1, changes.length), bw3 = Math.min(30, band3 * 0.56);
  const changeChart = <div className="fcchart">
    <svg viewBox={`0 0 ${W3} ${H3}`} role="img" aria-label={tr('Изменение поступлений к прошлому месяцу, %')} onMouseLeave={hide}>
      <defs><pattern id={'p' + uid} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="6" height="6" fill="#d9e9fc"/><line x1="0" y1="0" x2="0" y2="6" stroke="#257de0" strokeWidth="2"/></pattern>
        <pattern id={'n' + uid} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(135)"><rect width="6" height="6" fill="#fbdada"/><line x1="0" y1="0" x2="0" y2="6" stroke="#ec4647" strokeWidth="2"/></pattern></defs>
      {[-lim, -lim / 2, 0, lim / 2, lim].map(v => <g key={v}><line x1={L3} x2={W3 - R3} y1={y3(v)} y2={y3(v)} className={v === 0 ? 'fczero' : 'fcgrid'}/><text x={L3 - 8} y={y3(v) + 4} className="fcaxis" textAnchor="end">{pct(Math.round(v))}</text></g>)}
      {changes.map((c, i) => {
        const x = L3 + band3 * i + (band3 - bw3) / 2, up = c.value >= 0, h = Math.abs(y3(c.value) - y3(0));
        const solid = c.kind === 'past', fillId = up ? 'p' + uid : 'n' + uid;
        return <g key={c.month + c.kind} onMouseMove={e => show('p', e, <><strong>{monthFull(c.month)}{c.kind === 'now' ? ' · ' + tr('ожидается') : c.kind === 'next' ? ' · ' + tr('прогноз') : ''}</strong><span>{tr('К прошлому месяцу')}: <b>{pct(c.value)}</b></span></>)}>
          <rect x={L3 + band3 * i} y={T3} width={band3} height={H3 - T3 - B3} fill="transparent"/>
          <path d={barPath(x, up ? y3(c.value) : y3(0), bw3, h, up)} className={solid ? (up ? 'fcbar' : 'fcneg') : ''} fill={solid ? undefined : `url(#${fillId})`}/>
          {i >= changes.length - 3 && <text x={x + bw3 / 2} y={up ? y3(c.value) - 6 : y3(c.value) + 14} className="fclabel" textAnchor="middle">{pct(c.value)}</text>}
          <text x={x + bw3 / 2} y={H3 - 9} className={'fcaxis' + (c.kind !== 'past' ? ' strong' : '')} textAnchor="middle">{monthShort(c.month)}</text>
        </g>;
      })}
      {!changes.length && <text x={W3 / 2} y={H3 / 2} className="fcaxis" textAnchor="middle">{tr('Нужен хотя бы один полный месяц')}</text>}
    </svg>{tipFor('p')}</div>;

  const Trend = ({p}: {p: number | null}) => p === null ? <small className="muted">—</small>
    : <small className={p >= 0 ? 'goodtext' : 'debttext'}>{p >= 0 ? <TrendingUp size={13}/> : <TrendingDown size={13}/>} {pct(p)}</small>;

  return <section className="panel forecast">
    <div className="panelhead"><div><h3>{tr('Анализ поступлений и прогноз')}</h3><p>{tr('Сколько денег пришло по месяцам, сколько может прийти до конца месяца и в следующем месяце')}</p></div></div>
    <ul className="fcsay">{say.map((t, i) => <li key={i}>{t}</li>)}</ul>
    <div className="fctiles">
      <div><span>{tr('Этот месяц, по сегодня')}</span><strong>{short(mtd.now)}</strong><Trend p={mtd.change}/><small className="muted">{tr('к тем же дням прошлого месяца')}</small></div>
      <div><span>{tr('Ожидается за этот месяц')}</span><strong>{short(f.thisLikely)}</strong><Trend p={f.thisChange}/><small className="muted">{tr('если оплатят все, с долгами')}: {short(f.thisPossible)}</small></div>
      <div><span>{fill('Прогноз на {m}', {m: monthFull(next)})}</span><strong>{short(f.nextLikely)}</strong><Trend p={f.nextChange}/><small className="muted">{tr('к этому месяцу')}</small></div>
      <div><span>{tr('Оплачивают от начислений')}</span><strong>{f.rateMonths ? Math.round(f.rate * 100) + '%' : '—'}</strong><small className="muted">{f.rateMonths ? fill('за {k} мес.', {k: String(f.rateMonths)}) : tr('нет полных месяцев')}</small></div>
    </div>
    <div className="fcblock">
      <div className="fchead"><h4>{tr('Поступления по месяцам')}</h4>
        <span className="fclegend"><i className="fckey k1"/>{tr('Поступило')}<i className="fckey hatch"/>{tr('Прогноз')}<i className="fckey line2"/>{tr('Начислено')}</span></div>
      {monthsChart}
    </div>
    <div className="fcpair">
      <div className="fcblock"><div className="fchead"><h4>{tr('Этот месяц и прошлый: нарастающим итогом')}</h4>
        <span className="fclegend"><i className="fckey line1"/>{tr('Этот месяц')}<i className="fckey line2"/>{tr('Прошлый месяц')}</span></div>{cumChart}</div>
      <div className="fcblock"><div className="fchead"><h4>{tr('Рост или падение к прошлому месяцу')}</h4>
        <span className="fclegend"><i className="fckey k1"/>{tr('Рост')}<i className="fckey neg"/>{tr('Падение')}<i className="fckey hatch"/>{tr('Прогноз')}</span></div>{changeChart}</div>
    </div>
    <div className="tablewrap"><table className="fctable"><thead><tr><th>{tr('Месяц')}</th><th>{tr('Начислено')}</th><th>{tr('Поступило')}</th><th>{tr('К прошлому месяцу')}</th><th>{tr('Оплачено от начислений')}</th></tr></thead>
      <tbody>{months.map(m => <tr key={m.month}><td>{monthFull(m.month)}{m.current ? ' · ' + tr('по сегодня') : ''}</td><td className="numeric">{money(m.charged)}</td><td className="numeric">{money(m.received)}</td>
        <td>{m.current ? <Trend p={mtd.change}/> : <Trend p={m.change}/>}</td><td>{m.collected === null || m.current ? '—' : String(m.collected).replace('.', ',') + '%'}</td></tr>)}
        <tr className="totalrow"><td>{monthFull(mtd.month)} · {tr('ожидается')}</td><td></td><td className="numeric">{money(f.thisLikely)}</td><td><Trend p={f.thisChange}/></td><td></td></tr>
        <tr className="totalrow"><td>{monthFull(next)} · {tr('прогноз')}</td><td className="numeric">{money(f.nextCharges)}</td><td className="numeric">{money(f.nextLikely)}</td><td><Trend p={f.nextChange}/></td><td></td></tr></tbody></table></div>
    <p className="hint muted fcmethod">{fill('Как считается. «Ожидается» — уже поступившее плюс то, что стоят оставшиеся дни месяца, если дети будут ходить как обычно (приходили в {k} отмеченных дней), × доля начислений, которую родители оплачивали за последние полные месяцы ({r}). «Если оплатят все, с долгами» — если дети придут каждый оставшийся рабочий день и все долги, с начальными остатками, будут погашены. Следующий месяц — плата за сад детей, которые ходят ({c}), × обычная доля посещённых дней ({d}), минус авансы ({a}), × та же доля оплаты.', {k: Math.round(f.come * 100) + '%', r: f.rateMonths ? Math.round(f.rate * 100) + '%' : tr('истории пока нет — 100%'), c: String(f.children), d: Math.round(f.share * 100) + '%', a: sum(f.advances)})}</p>
  </section>;
}
