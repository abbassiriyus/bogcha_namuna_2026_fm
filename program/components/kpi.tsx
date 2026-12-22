'use client';
// «KPI» of the staff (lib/kpi.ts): a month, a position, every employee's score 0–100; a click opens the employee's sheet
// where the head types what the base cannot count (the parents' survey, lessons held, incidents …). Counted figures come
// by themselves: the group's attendance, lateness from «Приход и уход», how full the kindergarten is, the CRM conversion.
import {useEffect, useMemo, useState} from 'react';
import {Calculator, Download, FileText, UserPlus} from 'lucide-react';
import {useInterface} from '../lib/language';
import type {Row, State} from '../lib/model';
import {KPI_ROLES, kpiCards, kpiMax, teachersWithoutCard, type KpiCard, type KpiItem, type KpiLine} from '../lib/kpi';
import {docHtml, docXlsx, type Doc} from '../lib/table-doc';

type Props = {
  s: State; today: string; canWrite: boolean; busy: boolean;
  act: (type: string, payload: Row, onFailure?: (message: string) => void) => Promise<boolean>;
  onFile: (name: string, bytes: Uint8Array<ArrayBuffer>) => void; onPrint: (html: string) => void;
};
const monthName = (m: string) => { const [y, mm] = m.split('-'); return mm + '.' + y; };
const tone = (v: number | null) => v === null ? 'muted' : v >= 90 ? 'goodtext' : v >= 70 ? 'warntext' : 'debttext';
const num = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
// the counted figure's note is built of a few fixed words: each is translated on its own
const NOTE_WORDS = ['дет.', 'раб. дн.', 'опозданий', 'не пришёл', '— из «Приход и уход»', 'мест', 'договоров', 'заявок'];
const noteText = (note: string, tr: (t: string) => string) => NOTE_WORDS.reduce((v, w) => v.split(w).join(tr(w)), tr(note));
export const kpiValueText = (i: KpiItem, v: number | null) => v === null ? '—' : i.kind === 'pct' || i.kind === 'max100' ? num(v) + '%' : i.kind === 'rating' ? num(v) + ' / 5' : String(v);

export function KpiPage({s, today, canWrite, busy, act, onFile, onPrint}: Props) {
  const {tr} = useInterface();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [role, setRole] = useState('teacher');
  const [person, setPerson] = useState('');
  const [rules, setRules] = useState(false);
  const cards = useMemo(() => kpiCards(s, month), [s, month]);
  const shown = cards.filter(c => !role || c.role.id === role), chosen = cards.find(c => c.staff.id === person);
  const missing = teachersWithoutCard(s);
  const roleItems = KPI_ROLES.find(r => r.id === role)?.items ?? [];
  const closed = s.closed.includes(month);

  async function addTeachers() {
    for (const g of missing) await act('save', {entity: 'staff', row: {id: crypto.randomUUID(), name: String(g.teacher).trim(), role: 'Воспитатель', groupId: g.id, phone: '', salary: 0, schedule: '08:00–18:00', status: 'Работает'}});
  }
  const doc = (): Doc => {
    const list = role ? shown : cards;
    const items = role ? roleItems : [];
    return {title: tr('KPI сотрудников') + ' — ' + monthName(month), sub: role ? tr(KPI_ROLES.find(r => r.id === role)!.name) : tr('Все должности'), blocks: [{
      sheet: 'KPI', head: [[{text: '№'}, {text: tr('Сотрудник')}, {text: tr('Должность')}, ...items.map(i => ({text: tr(i.name) + ' (' + i.weight + '%)'})), {text: tr('Заполнено')}, {text: tr('KPI, баллов из 100')}]],
      rows: list.map((c, n) => [n + 1, String(c.staff.name), tr(c.role.name) + (c.groups.length ? ' · ' + c.groups.map(g => g.name).join(', ') : ''),
        ...items.map(i => { const l = c.lines.find(x => x.item.key === i.key)!; return l.value === null ? '—' : kpiValueText(i, l.value) + ' → ' + num(l.score!) + '%'; }),
        c.filled + ' / ' + c.lines.length, c.total ?? '—']),
    }]};
  };

  return <section className="panel kpipage">
    <div className="toolbar reporttools">
      <label className="inline">{tr('Месяц')}<input type="month" value={month} max={today.slice(0, 7)} onChange={e => e.target.value && setMonth(e.target.value)}/></label>
      <span className="presets">{[['', 'Все'], ...KPI_ROLES.map(r => [r.id, r.name])].map(([id, name]) => {
        const n = cards.filter(c => !id || c.role.id === id).length;
        return <button key={id} type="button" className={'chip' + (role === id ? ' active' : '')} onClick={() => setRole(id)}>{tr(name)} <small>{n}</small></button>;
      })}</span>
      <button type="button" onClick={() => setRules(!rules)}><Calculator size={16}/>{tr('Как считается')}</button>
      <button onClick={() => onFile('kpi-' + month + '.xlsx', docXlsx(doc()))}><Download size={16}/>{tr('Скачать Excel')}</button>
      <button onClick={() => onPrint(docHtml(doc()))}><FileText size={16}/>{tr('PDF / печать')}</button>
    </div>
    {rules && <div className="kpirules">
      <p>{tr('Каждый показатель даёт от 0 до 100% выполнения, итог — сумма по весам (как в таблице KPI). Незаполненный показатель не считается: итог считается по заполненным.')}</p>
      <ul><li>{tr('Доля или оценка: пропорционально цели (80% при цели 85% → 94%; 4,2 из 5 при цели 4,5 → 93%), не больше 100%.')}</li>
        <li>{tr('Цель «0» (травмы, нарушения, жалобы): 0 раз — 100%, 1 раз — 50%, 2 и больше — 0%.')}</li>
        <li>{tr('Расход продуктов «≤ 100%»: до нормы — 100%, каждый процент сверх нормы — минус 5.')}</li>
        <li>{tr('Сами считаются: посещаемость группы воспитателя, опоздания из «Приход и уход», наполняемость сада, конверсия заявок CRM — их не вводят. У дисциплины вводятся только нарушения по камерам, они добавляются к опозданиям.')}</li></ul>
    </div>}
    {role === 'teacher' && missing.length > 0 && <div className="kpinotice">
      <span>{tr('В группах указаны воспитатели без карточки сотрудника')}: <b>{missing.map(g => g.teacher + ' (' + g.name + ')').join(', ')}</b></span>
      {canWrite && <button className="primary" disabled={busy} onClick={addTeachers}><UserPlus size={16}/>{tr('Создать карточки')} ({missing.length})</button>}
    </div>}
    <div className="tablewrap"><table className="kpitable"><thead><tr><th>{tr('Сотрудник')}</th>{roleItems.map(i => <th key={i.key} className="kpicol" title={tr(i.how)}>{tr(i.name)}<small>{tr(i.goal)} · {i.weight}%</small></th>)}<th>{tr('Заполнено')}</th><th>{tr('KPI')}</th></tr></thead>
      <tbody>{shown.map(c => <tr key={c.staff.id} className={person === c.staff.id ? 'selected' : ''} onClick={() => setPerson(person === c.staff.id ? '' : c.staff.id)}>
        <td><button className="textbtn" type="button"><strong>{c.staff.name}</strong></button><small>{tr(c.role.name)}{c.groups.length ? ' · ' + c.groups.map(g => g.name).join(', ') : c.role.id === 'teacher' ? ' · ' + tr('группа не указана') : ''}</small></td>
        {roleItems.map(i => { const l = c.lines.find(x => x.item.key === i.key)!; return <td key={i.key} className="kpicol" data-label={tr(i.name)}>{l.value === null ? <span className="muted">—</span> : <>{kpiValueText(i, l.value)}<small className={tone(l.score)}>{num(l.score!)}%</small></>}</td>; })}
        <td data-label={tr('Заполнено')}>{c.filled} / {c.lines.length}</td>
        <td data-label="KPI"><strong className={'kpitotal ' + (c.filled < c.lines.length ? 'muted' : tone(c.total))}>{c.total === null ? '—' : num(c.total)}</strong>{c.total !== null && c.filled < c.lines.length && <small className="muted">{tr('предварительно')}</small>}</td></tr>)}</tbody>
      {shown.length > 0 && <tfoot><tr className="totalrow"><td>{tr('Средний KPI')}</td>{roleItems.map(i => <td key={i.key} className="kpicol"></td>)}<td></td>
        <td><strong>{(() => { const v = shown.filter(c => c.total !== null); return v.length ? num(v.reduce((a, c) => a + c.total!, 0) / v.length) : '—'; })()}</strong></td></tr></tfoot>}</table>
      {!shown.length && <p className="empty muted">{tr('Нет сотрудников с этой должностью. Должность указывается в карточке сотрудника.')}</p>}</div>
    {chosen && <KpiSheet key={chosen.staff.id + month} card={chosen} month={month} canWrite={canWrite && !closed} busy={busy} act={act}/>}
    <p className="hint muted">{tr('Нажмите на сотрудника, чтобы открыть его показатели и внести оценки за месяц.')}{closed ? ' ' + tr('Месяц закрыт: изменить оценки нельзя.') : ''}</p>
  </section>;
}

function KpiSheet({card, month, canWrite, busy, act}: {card: KpiCard; month: string; canWrite: boolean; busy: boolean; act: Props['act']}) {
  const {tr} = useInterface();
  return <div className="kpisheet spaceabove">
    <div className="kpisheethead"><div><h3>{card.staff.name}</h3><small>{tr(card.role.name)}{card.groups.length ? ' · ' + card.groups.map(g => g.name).join(', ') : ''} · {monthName(month)}</small></div>
      <strong className={'kpitotal big ' + (card.filled < card.lines.length ? 'muted' : tone(card.total))} title={card.filled < card.lines.length ? tr('предварительно: заполнены не все показатели') : undefined}>{card.total === null ? '—' : num(card.total)}<small>/ 100</small></strong></div>
    <div className="tablewrap"><table className="kpisheettable"><thead><tr><th>{tr('Показатель')}</th><th>{tr('Цель')}</th><th>{tr('Вес')}</th><th>{tr('Посчитано')}</th><th>{tr('Ввести')}</th><th>{tr('Итог')}</th><th>{tr('Выполнение')}</th><th>{tr('Баллы')}</th></tr></thead>
      <tbody>{card.lines.map(l => <KpiRow key={l.item.key} line={l} month={month} staffId={String(card.staff.id)} canWrite={canWrite} busy={busy} act={act}/>)}</tbody>
      <tfoot><tr className="totalrow"><td>{tr('Итого')}</td><td></td><td>100%</td><td></td><td></td><td></td><td>{card.filled} / {card.lines.length} {tr('заполнено')}</td><td><strong>{card.total === null ? '—' : num(card.total)}</strong></td></tr></tfoot></table></div>
  </div>;
}

function KpiRow({line: l, month, staffId, canWrite, busy, act}: {line: KpiLine; month: string; staffId: string; canWrite: boolean; busy: boolean; act: Props['act']}) {
  const {tr} = useInterface();
  const i = l.item, saved = l.typed === null ? '' : String(l.typed).replace('.', ',');
  const [draft, setDraft] = useState(saved);
  const [err, setErr] = useState('');
  useEffect(() => setDraft(saved), [saved]);
  const save = async (typed: string) => {
    const v = typed.trim().replace(',', '.');
    if (v === saved.replace(',', '.')) return;
    if (v !== '' && !(Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= kpiMax(i))) { setErr(tr('от 0 до') + ' ' + kpiMax(i)); return; }
    setErr('');
    await act('kpi', {month, staffId, key: i.key, value: v === '' ? null : Number(v)}, m => setErr(tr(m)));
  };
  const hint = i.key === 'discipline' ? tr('нарушений по камерам') : i.kind === 'rating' ? tr('оценка 0–5') : i.kind === 'count0' ? tr('сколько раз') : '%';
  return <tr>
    <td><strong>{tr(i.name)}</strong><small>{tr(i.how)}</small></td>
    <td data-label={tr('Цель')}>{tr(i.goal)}</td><td data-label={tr('Вес')}>{i.weight}%</td>
    <td data-label={tr('Посчитано')}>{i.auto ? <>{l.counted === null ? <span className="muted">—</span> : kpiValueText(i, l.counted)}<small className="muted">{noteText(l.countedNote, tr)}</small></> : <span className="muted">{tr('вручную')}</span>}</td>
    <td data-label={tr('Ввести')}>{i.auto && i.key !== 'discipline' ? <small className="muted">{tr('считается само')}</small> : <><div className="kpiinput"><input inputMode="decimal" aria-label={tr(i.name)} placeholder={hint} value={draft} disabled={!canWrite || busy} onChange={e => setDraft(e.target.value)} onBlur={e => save(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}/></div>{err && <small className="debttext">{err}</small>}</>}</td>
    <td data-label={tr('Итог')}>{kpiValueText(i, l.value)}</td>
    <td data-label={tr('Выполнение')}>{l.score === null ? <span className="muted">{tr('не заполнено')}</span> : <span className={tone(l.score)}>{num(l.score)}%</span>}</td>
    <td data-label={tr('Баллы')}>{l.points === null ? '—' : num(l.points)}</td>
  </tr>;
}
