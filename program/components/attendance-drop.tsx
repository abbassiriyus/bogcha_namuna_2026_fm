'use client';
// «Davomati pasaygan bolalar»: for any chosen period, which attending children come less than before, come rarely,
// or have not come for several working days in a row — with the reasons written in the journal. Excel / PDF.
import {useMemo, useState} from 'react';
import {AlertTriangle, Download, FileText, Search} from 'lucide-react';
import {useInterface} from '../lib/language';
import type {Row, State} from '../lib/model';
import {attendanceDrop, shiftDays, type DropReason} from '../lib/attendance-drop';
import {periods, type PeriodName} from '../lib/cash-sheet';
import {docHtml, docXlsx, type Doc} from '../lib/table-doc';

type Props = {s: State; today: string; onChild?: (child: Row) => void; onFile: (name: string, bytes: Uint8Array<ArrayBuffer>) => void; onPrint: (html: string) => void};
const dmy = (d: string) => d ? d.split('-').reverse().join('.') : '—';
const reasonName: Record<DropReason, string> = {drop: 'Посещаемость упала', low: 'Ходит редко', streak: 'Не ходит несколько дней подряд'};

export function AttendanceDrop({s, today, onChild, onFile, onPrint}: Props) {
  const {tr} = useInterface();
  const presets = periods(today);
  const [from, setFrom] = useState(shiftDays(today, -13));
  const [to, setTo] = useState(today);
  const [group, setGroup] = useState('');
  const [drop, setDrop] = useState(20);
  const [low, setLow] = useState(60);
  const [streak, setStreak] = useState(3);
  const [onlyFlagged, setOnlyFlagged] = useState(true);
  const [query, setQuery] = useState('');
  const r = useMemo(() => attendanceDrop(s, {from, to, drop, low, streak, groupId: group || undefined}), [s, from, to, drop, low, streak, group]);
  const q = query.trim().toLowerCase();
  const flagged = r.rows.filter(x => x.reasons.length);
  const rows = r.rows.filter(x => (!onlyFlagged || x.reasons.length) && (!q || String(x.child.name).toLowerCase().includes(q)));
  const groupName = (id: unknown) => s.groups.find(g => g.id === id)?.name ?? '—';
  const pct = (v: number | null) => v === null ? '—' : String(v).replace('.', ',') + '%';
  const pp = (v: number | null) => v === null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + String(Math.abs(v)).replace('.', ',') + ' ' + tr('п.п.');
  const count = (k: DropReason) => flagged.filter(x => x.reasons.includes(k)).length;
  const why = (x: typeof r.rows[number]) => [x.ill ? tr('болел') + ' ' + x.ill : '', x.asked ? tr('заявление') + ' ' + x.asked : '', x.noReason ? tr('без причины') + ' ' + x.noReason : ''].filter(Boolean).join(' · ');
  const tail = (n: number) => { setFrom(shiftDays(today, -(n - 1))); setTo(today); };

  function doc(): Doc {
    return {title: (s.settings?.name || 'Namuna Baby') + ' — ' + tr('Дети с падающей посещаемостью'),
      sub: tr('Период') + ': ' + dmy(from) + ' – ' + dmy(to) + ' · ' + tr('сравнение с') + ' ' + dmy(r.prevFrom) + ' – ' + dmy(r.prevTo) + (group ? ' · ' + groupName(group) : ''),
      blocks: [{sheet: tr('Посещаемость'), widths: [5, 30, 16, 10, 10, 12, 12, 14, 12, 30, 12, 40],
        head: [[{text: '№'}, {text: tr('Ребёнок')}, {text: tr('Группа')}, {text: tr('Рабочих дней')}, {text: tr('Пришёл, дней')}, {text: tr('Посещаемость')}, {text: tr('Раньше')},
          {text: tr('Изменение, п.п.')}, {text: tr('Подряд не ходит, дн.')}, {text: tr('Причины пропусков')}, {text: tr('Последний раз был')}, {text: tr('Внимание')}]],
        rows: rows.map((x, i) => [i + 1, String(x.child.name), groupName(x.child.groupId), x.worked, x.came, pct(x.rate), pct(x.prevRate), pp(x.change), x.streak || null, why(x), dmy(x.lastCame), x.reasons.map(k => tr(reasonName[k])).join('; ')])}]};
  }

  return <section className="panel attdrop">
    <div className="panelhead"><div><h3>{tr('Дети с падающей посещаемостью')}</h3><p>{tr('Выберите любой период: программа сравнит его с таким же периодом перед ним')}</p></div>
      <div className="actions"><button onClick={() => onFile('davomat-' + from + '_' + to + '.xlsx', docXlsx(doc()))}><Download size={16}/>{tr('Скачать Excel')}</button>
        <button onClick={() => onPrint(docHtml(doc()))}><FileText size={16}/>{tr('PDF / печать')}</button></div></div>
    <div className="toolbar reporttools">
      <span className="presets">
        <button type="button" className={'chip' + (from === shiftDays(today, -13) && to === today ? ' active' : '')} onClick={() => tail(14)}>{tr('Последние 14 дней')}</button>
        <button type="button" className={'chip' + (from === shiftDays(today, -29) && to === today ? ' active' : '')} onClick={() => tail(30)}>{tr('Последние 30 дней')}</button>
        {([['week', 'Эта неделя'], ['lastWeek', 'Прошлая неделя'], ['month', 'Этот месяц'], ['lastMonth', 'Прошлый месяц']] as [PeriodName, string][])
          .map(([id, name]) => <button key={id} type="button" className={'chip' + (presets[id][0] === from && presets[id][1] === to ? ' active' : '')} onClick={() => { setFrom(presets[id][0]); setTo(presets[id][1]); }}>{tr(name)}</button>)}
      </span>
      <label className="inline">{tr('с')}<input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)}/></label>
      <label className="inline">{tr('по')}<input type="date" value={to} min={from} max={today} onChange={e => e.target.value && setTo(e.target.value)}/></label>
      <select aria-label={tr('Группа')} value={group} onChange={e => setGroup(e.target.value)}><option value="">{tr('Все группы')}</option>{s.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
    </div>
    <div className="toolbar reporttools">
      <label className="inline">{tr('Упала на')}<select value={drop} onChange={e => setDrop(Number(e.target.value))}>{[10, 20, 30, 40].map(v => <option key={v} value={v}>{v} {tr('п.п. и больше')}</option>)}</select></label>
      <label className="inline">{tr('Ходит реже')}<select value={low} onChange={e => setLow(Number(e.target.value))}>{[50, 60, 70, 80].map(v => <option key={v} value={v}>{v}%</option>)}</select></label>
      <label className="inline">{tr('Подряд не ходит')}<select value={streak} onChange={e => setStreak(Number(e.target.value))}>{[2, 3, 5, 7].map(v => <option key={v} value={v}>{v} {tr('дн. и больше')}</option>)}</select></label>
      <label className="inline"><input type="checkbox" checked={onlyFlagged} onChange={e => setOnlyFlagged(e.target.checked)}/>{tr('Только требующие внимания')}</label>
      <div className="search"><Search size={17}/><input placeholder={tr('Имя ребёнка')} value={query} onChange={e => setQuery(e.target.value)}/></div>
    </div>
    <p className="attsay">{r.worked.length
      ? <>{tr('Сад работал')} <strong>{r.worked.length}</strong> {tr('дн.')} ({tr('раньше')}: {r.prevWorked.length}). {tr('Требуют внимания')}: <strong className={flagged.length ? 'debttext' : ''}>{flagged.length}</strong> {tr('из')} {r.rows.length}
        {flagged.length > 0 && <> — {tr('упала посещаемость')}: {count('drop')}, {tr('ходят редко')}: {count('low')}, {tr('подряд не ходят')}: {count('streak')}</>}.</>
      : tr('За выбранный период в журнале нет отметок посещаемости')}</p>
    <div className="tablewrap"><table className="atttable"><thead><tr><th>{tr('Ребёнок')}</th><th>{tr('Группа')}</th><th>{tr('Посещаемость')}</th><th>{tr('Раньше')}</th><th>{tr('Изменение, п.п.')}</th><th>{tr('Подряд не ходит')}</th><th>{tr('Причины пропусков')}</th><th>{tr('Последний раз был')}</th><th>{tr('Внимание')}</th></tr></thead>
      <tbody>{rows.map(x => <tr key={x.child.id}>
        <td>{onChild ? <button className="textbtn" type="button" onClick={() => onChild(x.child)}><strong>{x.child.name}</strong></button> : <strong>{x.child.name}</strong>}<small>{x.child.parent} {x.child.phone}</small></td>
        <td>{groupName(x.child.groupId)}</td>
        <td><div className="attmeter" title={x.came + ' / ' + x.worked}><i style={{width: (x.rate ?? 0) + '%'}}/></div><small>{pct(x.rate)} · {x.came}/{x.worked}</small></td>
        <td>{pct(x.prevRate)}</td>
        <td className={x.change !== null && x.change < 0 ? 'debttext' : ''}>{pp(x.change)}</td>
        <td className={x.streak >= streak ? 'debttext' : ''}>{x.streak ? x.streak + ' ' + tr('дн.') : '—'}</td>
        <td><small>{why(x) || '—'}</small></td>
        <td>{dmy(x.lastCame)}</td>
        <td>{x.reasons.map(k => <span key={k} className="badge orange attbadge"><AlertTriangle size={11}/> {tr(reasonName[k])}</span>)}</td>
      </tr>)}</tbody></table>
      {!rows.length && <p className="empty muted">{tr(onlyFlagged ? 'Детей, требующих внимания, нет' : 'Нет детей по выбранным условиям')}</p>}</div>
    <p className="hint muted">{tr('Посещаемость — доля рабочих дней сада (дней с отметками в журнале), когда ребёнок пришёл; для новых детей — с даты поступления. «Раньше» — такой же по длине период перед выбранным.')}</p>
  </section>;
}
