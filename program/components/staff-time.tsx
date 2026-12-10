'use client';
// «Kelish-ketish» of the staff: each working day the person in charge writes when every employee came and left
// (or why they did not: ill, on leave, time off, absent, day off). The period view is the time sheet: days, hours,
// lateness against the start of the card's schedule; it downloads as Excel or opens as a page to print / save as PDF.
import {useRef, useState} from 'react';
import {Clock, Download, FileText, LogIn, LogOut, Search} from 'lucide-react';
import {useInterface} from '../lib/language';
import {staffDayStatuses, type Row, type State} from '../lib/model';
import {periods, daysOf, type PeriodName} from '../lib/cash-sheet';
import {hoursText, lateMinutes, scheduleStart, staffTimesheet, workedMinutes} from '../lib/staff-time';
import {docHtml, docXlsx, type Doc, type DocBlock} from '../lib/table-doc';

type Props = {
  s: State; today: string; canWrite: boolean; busy: boolean;
  act: (type: string, payload: Row, onFailure?: (message: string) => void) => Promise<boolean>;
  onFile: (name: string, bytes: Uint8Array<ArrayBuffer>) => void; onPrint: (html: string) => void;
};
type Draft = {in: string; out: string; status: string; note: string};
const dmy = (d: string) => d.split('-').reverse().join('.');
const nowTime = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const shortCode: Record<string, string> = {'Болеет': 'Б', 'Отпуск': 'О', 'Отгул': 'Р', 'Не пришёл': 'Н', 'Выходной': 'В'};

export function StaffTimePage({s, today, canWrite, busy, act, onFile, onPrint}: Props) {
  const {tr} = useInterface();
  const [view, setView] = useState<'day' | 'period'>('day');
  const [date, setDate] = useState(today);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [person, setPerson] = useState('');
  const presets = periods(today);
  const q = query.trim().toLowerCase();
  const saved = (id: string, day = date) => (s.staffTimes ?? []).find(x => x.date === day && x.staffId === id);
  const draftOf = (id: string): Draft => drafts[date + ':' + id] ?? (() => { const r = saved(id); return {in: r?.in ?? '', out: r?.out ?? '', status: r ? r.status : '', note: r?.note ?? ''}; })();
  const people = s.staff.filter(x => (x.status === 'Работает' || saved(x.id)) && (!q || String(x.name).toLowerCase().includes(q)))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ru'));

  // Saves go one after another (a second change while the first is on its way is not lost); the draft stays on screen until saved.
  const queue = useRef<Promise<void>>(Promise.resolve());
  function save(id: string, next: Draft) {
    const key = date + ':' + id, day = date, status = next.in || next.out ? 'Пришёл' : next.status;
    setDrafts(d => ({...d, [key]: next}));
    queue.current = queue.current.then(async () => {
      await act('staffTime', {date: day, staffId: id, in: next.in, out: next.out, status, note: next.note});
      setDrafts(d => { if (d[key] !== next) return d; const copy = {...d}; delete copy[key]; return copy; });
    });
  }
  // a typed time or comment is saved by itself 1.5 s after the last change, or at once when the field is left
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const saveDraft = (id: string) => { clearTimeout(timers.current[date + ':' + id]); const d = drafts[date + ':' + id]; if (d) save(id, d); };
  const edit = (id: string, patch: Partial<Draft>) => {
    const key = date + ':' + id, next = {...draftOf(id), ...patch};
    setDrafts(d => ({...d, [key]: next}));
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(() => save(id, next), 1500);
  };

  const sheet = staffTimesheet(s, from, to);
  const chosen = sheet.find(p => p.staff.id === person);
  const dayList = daysOf(from, to);
  function doc(): Doc {
    const name = s.settings?.name || 'Namuna Baby';
    const summary: DocBlock = {sheet: tr('Табель'), widths: [30, 18, 12, 12, 12, 14, 10, 10, 10, 10, 10],
      head: [[{text: tr('Сотрудник')}, {text: tr('Должность')}, {text: tr('Пришёл, дней')}, {text: tr('Опозданий')}, {text: tr('Опоздание, мин')}, {text: tr('Отработано, ч:мин')},
        {text: tr('Болеет')}, {text: tr('Отпуск')}, {text: tr('Отгул')}, {text: tr('Не пришёл')}, {text: tr('Выходной')}]],
      rows: sheet.map(p => [String(p.staff.name), tr(String(p.staff.role ?? '')), p.came, p.late, p.lateMinutes, hoursText(p.minutes), p.ill, p.leave, p.off, p.absent, p.dayOff]),
      total: [tr('Итого'), '', sheet.reduce((v, p) => v + p.came, 0), sheet.reduce((v, p) => v + p.late, 0), sheet.reduce((v, p) => v + p.lateMinutes, 0), hoursText(sheet.reduce((v, p) => v + p.minutes, 0)),
        sheet.reduce((v, p) => v + p.ill, 0), sheet.reduce((v, p) => v + p.leave, 0), sheet.reduce((v, p) => v + p.off, 0), sheet.reduce((v, p) => v + p.absent, 0), sheet.reduce((v, p) => v + p.dayOff, 0)]};
    const grid: DocBlock = {sheet: tr('По дням'), caption: tr('Часы по дням') + ' (' + Object.entries(shortCode).map(([k, v]) => v + ' — ' + tr(k)).join(', ') + ')', newPage: true,
      widths: [28, ...dayList.map(() => 6)],
      head: [[{text: tr('Сотрудник')}, ...dayList.map(d => ({text: d.slice(8, 10) + '.' + d.slice(5, 7)}))]],
      rows: sheet.map(p => [String(p.staff.name), ...dayList.map(d => { const r = p.days.find(x => x.date === d); return !r ? '' : r.status === 'Пришёл' ? (hoursText(workedMinutes(r)) || r.in || '+') : shortCode[r.status] ?? ''; })])};
    const details: DocBlock = {sheet: tr('Записи'), caption: tr('Все записи'), newPage: true, widths: [12, 30, 10, 10, 12, 14, 14, 30],
      head: [[{text: tr('Дата')}, {text: tr('Сотрудник')}, {text: tr('Пришёл')}, {text: tr('Ушёл')}, {text: tr('Отработано, ч:мин')}, {text: tr('Опоздание, мин')}, {text: tr('Статус')}, {text: tr('Комментарий')}]],
      rows: sheet.flatMap(p => p.days.map(r => [dmy(r.date), String(p.staff.name), r.in ?? '', r.out ?? '', hoursText(workedMinutes(r)), lateMinutes(r, p.staff) || null, tr(r.status), String(r.note ?? '')]))
        .sort((a, b) => String(a[0]).split('.').reverse().join() < String(b[0]).split('.').reverse().join() ? -1 : 1)};
    return {title: name + ' — ' + tr('Табель сотрудников'), sub: tr('Период') + ': ' + (from === to ? dmy(from) : dmy(from) + ' – ' + dmy(to)), blocks: dayList.length <= 62 ? [summary, grid, details] : [summary, details]};
  }

  return <>
    <div className="tabs cashtabs" role="tablist">
      <button role="tab" aria-selected={view === 'day'} className={view === 'day' ? 'active' : ''} onClick={() => setView('day')}>{tr('Приход и уход за день')}</button>
      <button role="tab" aria-selected={view === 'period'} className={view === 'period' ? 'active' : ''} onClick={() => setView('period')}>{tr('Табель за период')}</button>
    </div>
    {view === 'day' && <section className="panel stafftime">
      <div className="toolbar reporttools">
        <label className="inline">{tr('Дата')}<input type="date" value={date} max={today} onChange={e => e.target.value && setDate(e.target.value)}/></label>
        {date !== today && <button type="button" className="chip" onClick={() => setDate(today)}>{tr('Сегодня')}</button>}
        <div className="search"><Search size={17}/><input placeholder={tr('Имя сотрудника')} value={query} onChange={e => setQuery(e.target.value)}/></div>
        <span className="muted">{tr('Пришли')}: <strong>{people.filter(x => saved(x.id)?.status === 'Пришёл').length}</strong> / {people.length}</span>
      </div>
      <div className="tablewrap"><table><thead><tr><th>{tr('Сотрудник')}</th><th>{tr('График')}</th><th>{tr('Пришёл')}</th><th>{tr('Ушёл')}</th><th>{tr('Статус')}</th><th>{tr('Отработано')}</th><th>{tr('Комментарий')}</th></tr></thead>
        <tbody>{people.map(x => { const d = draftOf(x.id), r = saved(x.id), late = lateMinutes({in: d.in}, x), worked = workedMinutes({in: d.in, out: d.out});
          return <tr key={x.id}>
            <td><strong>{x.name}</strong><small>{tr(x.role)}</small></td>
            <td><small>{x.schedule || '—'}</small></td>
            <td><div className="timecell"><input type="time" aria-label={tr('Пришёл')} value={d.in} disabled={!canWrite} onChange={e => edit(x.id, {in: e.target.value})} onBlur={() => saveDraft(x.id)}/>
              {canWrite && !d.in && date === today && <button type="button" className="chip" disabled={busy} onClick={() => save(x.id, {...d, in: nowTime(), status: 'Пришёл'})}><LogIn size={13}/>{tr('Пришёл')}</button>}</div>
              {late > 0 && <small className="debttext">{tr('Опоздание')} {late} {tr('мин')}</small>}</td>
            <td><div className="timecell"><input type="time" aria-label={tr('Ушёл')} value={d.out} disabled={!canWrite || !d.in} onChange={e => edit(x.id, {out: e.target.value})} onBlur={() => saveDraft(x.id)}/>
              {canWrite && d.in && !d.out && date === today && <button type="button" className="chip" disabled={busy} onClick={() => save(x.id, {...d, out: nowTime()})}><LogOut size={13}/>{tr('Ушёл')}</button>}</div></td>
            <td><select aria-label={tr('Статус')} value={d.in || d.out ? 'Пришёл' : d.status} disabled={!canWrite || Boolean(d.in || d.out)} onChange={e => save(x.id, {...d, status: e.target.value})}>
              <option value="">{tr('Не отмечен')}</option>{staffDayStatuses.map(k => <option key={k} value={k}>{tr(k)}</option>)}</select></td>
            <td>{worked ? hoursText(worked) : r?.status === 'Пришёл' ? <Clock size={14}/> : ''}</td>
            <td><input aria-label={tr('Комментарий')} value={d.note} maxLength={200} disabled={!canWrite || !(d.in || d.out || d.status)} onChange={e => edit(x.id, {note: e.target.value})} onBlur={() => saveDraft(x.id)}/></td>
          </tr>; })}</tbody></table>
        {!people.length && <p className="empty muted">{tr('Нет работающих сотрудников')}</p>}</div>
      <p className="hint muted">{tr('Опоздание считается от начала графика в карточке сотрудника (например, 08:00–18:00). Чтобы убрать отметку, очистите время и выберите «Не отмечен».')}</p>
    </section>}
    {view === 'period' && <section className="panel stafftime">
      <div className="toolbar reporttools">
        <span className="presets">{([['today', 'Сегодня'], ['week', 'Эта неделя'], ['lastWeek', 'Прошлая неделя'], ['month', 'Этот месяц'], ['lastMonth', 'Прошлый месяц']] as [PeriodName, string][])
          .map(([id, name]) => <button key={id} type="button" className={'chip' + (presets[id][0] === from && presets[id][1] === to ? ' active' : '')} onClick={() => { setFrom(presets[id][0]); setTo(presets[id][1]); }}>{tr(name)}</button>)}</span>
        <label className="inline">{tr('с')}<input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)}/></label>
        <label className="inline">{tr('по')}<input type="date" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)}/></label>
        <button onClick={() => onFile('tabel-' + from + '_' + to + '.xlsx', docXlsx(doc()))}><Download size={16}/>{tr('Скачать Excel')}</button>
        <button onClick={() => onPrint(docHtml(doc()))}><FileText size={16}/>{tr('PDF / печать')}</button>
      </div>
      <div className="tablewrap"><table><thead><tr><th>{tr('Сотрудник')}</th><th>{tr('Пришёл, дней')}</th><th>{tr('Опозданий')}</th><th>{tr('Отработано, ч:мин')}</th><th>{tr('Болеет')}</th><th>{tr('Отпуск')}</th><th>{tr('Отгул')}</th><th>{tr('Не пришёл')}</th><th>{tr('Выходной')}</th></tr></thead>
        <tbody>{sheet.map(p => <tr key={p.staff.id} className={person === p.staff.id ? 'selected' : ''}>
          <td><button className="textbtn" type="button" onClick={() => setPerson(person === p.staff.id ? '' : p.staff.id)}><strong>{p.staff.name}</strong></button><small>{tr(p.staff.role)}</small></td>
          <td>{p.came}</td><td>{p.late ? <span className="debttext">{p.late} · {p.lateMinutes} {tr('мин')}</span> : ''}</td><td>{hoursText(p.minutes)}</td>
          <td>{p.ill || ''}</td><td>{p.leave || ''}</td><td>{p.off || ''}</td><td>{p.absent ? <span className="debttext">{p.absent}</span> : ''}</td><td>{p.dayOff || ''}</td></tr>)}</tbody></table>
        {!sheet.length && <p className="empty muted">{tr('Нет работающих сотрудников')}</p>}</div>
      {chosen && <div className="tablewrap spaceabove"><h3>{chosen.staff.name}</h3><table><thead><tr><th>{tr('Дата')}</th><th>{tr('Пришёл')}</th><th>{tr('Ушёл')}</th><th>{tr('Отработано')}</th><th>{tr('Статус')}</th><th>{tr('Комментарий')}</th></tr></thead>
        <tbody>{chosen.days.map(r => <tr key={r.id}><td>{dmy(r.date)}</td><td>{r.in}{lateMinutes(r, chosen.staff) > 0 && <small className="debttext"> +{lateMinutes(r, chosen.staff)} {tr('мин')}</small>}</td><td>{r.out}</td><td>{hoursText(workedMinutes(r))}</td><td>{tr(r.status)}</td><td><small>{r.note}</small></td></tr>)}</tbody></table>
        {!chosen.days.length && <p className="empty muted">{tr('За выбранный период записей нет')}</p>}</div>}
      <p className="hint muted">{tr('Начало рабочего дня для опозданий')}: {tr('из графика в карточке сотрудника')}{sheet[0] && scheduleStart(sheet[0].staff.schedule) ? ' (' + tr('например') + ' ' + scheduleStart(sheet[0].staff.schedule) + ')' : ''}.</p>
    </section>}
  </>;
}
