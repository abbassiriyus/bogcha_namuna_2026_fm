'use client';
// The nurse's page: the morning check of the day (temperature, skin, mouth) and the printed journal of a period.
import {useMemo, useState} from 'react';
import {Check, Download, FileText, Search, Sparkles} from 'lucide-react';
import {useInterface} from '../lib/language';
import {isPresent, type Row, type State} from '../lib/model';
import {healthColumns, healthJournal, healthRecord, hot, journalHtml, journalRows, parseTemperature, shortDate} from '../lib/health';

type Draft = {temp: string; skin: string; mouth: string};
type Props = {
  s: State; today: string; canWrite: boolean; busy: boolean;
  act: (type: string, payload: Row, onFailure?: (message: string) => void) => Promise<boolean>;
  say: (message: string) => void;
  onExport: (name: string, rows: string[][]) => void;
};

const skinWords = {ru: ['чистая', 'сыпь', 'покраснение', 'ссадина'], uz: ['toza', 'toshma', 'qizarish', 'shilinish']};
const mouthWords = {ru: ['чистая', 'покраснение', 'налёт', 'язвочки'], uz: ['toza', 'qizarish', 'karash', 'yaracha']};

export function HealthPage({s, today, canWrite, busy, act, say, onExport}: Props) {
  const {tr, language} = useInterface();
  const lang = language === 'uz' ? 'uz' : 'ru';
  const [date, setDate] = useState(today);
  const [group, setGroup] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState('');
  // several children ticked at once get the same temperature (and skin / mouth) in one go, then «Сохранить»
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<Draft>({temp: '', skin: '', mouth: ''});
  const changed = Object.keys(drafts).length;

  const children = useMemo(() => {
    const q = query.trim().toLowerCase();
    return s.children
      .filter(c => (c.status === 'Посещает' || healthRecord(s, date, c.id)) && (!group || c.groupId === group) && (!q || String(c.name).toLowerCase().includes(q)))
      .filter(c => {
        const rec = healthRecord(s, date, c.id);
        if (filter === 'present') return s.attendance.some(a => a.childId === c.id && a.date === date && isPresent(a.status));
        if (filter === 'empty') return !rec && !drafts[c.id];
        if (filter === 'high') return hot(rec) || (parseTemperature(drafts[c.id]?.temp) ?? 0) >= 37.1;
        return true;
      })
      .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ru'));
  }, [s, date, group, query, filter, drafts]);

  const value = (c: Row): Draft => drafts[c.id] ?? (() => {
    const r = healthRecord(s, date, c.id);
    return {temp: typeof r?.temp === 'number' ? r.temp.toFixed(1).replace('.', ',') : '', skin: r?.skin ?? '', mouth: r?.mouth ?? ''};
  })();
  const edit = (c: Row, key: keyof Draft, v: string) => setDrafts(d => ({...d, [c.id]: {...value(c), [key]: v}}));
  function changeDate(next: string) {
    if (!next || next > today) return;
    if (changed && !window.confirm(tr('Несохранённые записи будут потеряны. Перейти на другую дату?'))) return;
    setDrafts({}); setError(''); setPicked(new Set()); setDate(next);
  }
  function allClean() {
    const clean = lang === 'uz' ? 'toza' : 'чистая';
    setDrafts(d => {
      const next = {...d};
      for (const c of children) { const v = next[c.id] ?? value(c); if (!v.skin || !v.mouth) next[c.id] = {...v, skin: v.skin || clean, mouth: v.mouth || clean}; }
      return next;
    });
  }
  const shownPicked = children.filter(c => picked.has(c.id));
  const allPicked = children.length > 0 && shownPicked.length === children.length;
  const togglePick = (id: string) => setPicked(p => { const next = new Set(p); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  function applyBulk() {
    setError('');
    if (!shownPicked.length) { setError('Отметьте детей галочкой'); return; }
    if (!bulk.temp.trim() && !bulk.skin.trim() && !bulk.mouth.trim()) { setError('Укажите температуру, кожу или полость рта'); return; }
    if (bulk.temp.trim() && parseTemperature(bulk.temp) === null) { setError('Температура: от 34 до 42,5'); return; }
    setDrafts(d => {
      const next = {...d};
      for (const c of shownPicked) { const v = next[c.id] ?? value(c); next[c.id] = {temp: bulk.temp.trim() || v.temp, skin: bulk.skin.trim() || v.skin, mouth: bulk.mouth.trim() || v.mouth}; }
      return next;
    });
    setPicked(new Set());
  }
  async function save() {
    setError('');
    const rows = Object.entries(drafts).map(([childId, d]) => ({childId, temp: d.temp.trim(), skin: d.skin.trim(), mouth: d.mouth.trim()}));
    const wrong = rows.find(r => parseTemperature(r.temp) === null);
    if (wrong) { setError(tr('Температура: от 34 до 42,5') + ' — ' + (s.children.find(c => c.id === wrong.childId)?.name ?? '')); return; }
    const ok = await act('health', {date, rows: rows.map(r => ({...r, temp: parseTemperature(r.temp) ?? null}))}, setError);
    if (ok) { setDrafts({}); say('Сохранено'); }
  }

  return <>
    <div className="pagehead"><div><h1>{tr('Медицинский осмотр')}</h1><p>{tr('Утренний осмотр детей: температура тела, кожа, полость рта')}</p></div>
      <div className="actions">{canWrite && <button className="primary" disabled={busy || !changed} onClick={save}><Check size={16}/>{tr('Сохранить')}{changed ? ' · ' + changed : ''}</button>}</div></div>
    <section className="panel health">
      <div className="toolbar">
        <label className="inline">{tr('Дата')}<input type="date" value={date} max={today} onChange={e => changeDate(e.target.value)}/></label>
        <select aria-label={tr('Группа')} value={group} onChange={e => setGroup(e.target.value)}><option value="">{tr('Все группы')}</option>{s.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        <div className="search"><Search size={17}/><input placeholder={tr('Имя ребёнка')} value={query} onChange={e => setQuery(e.target.value)}/></div>
        <select aria-label={tr('Фильтр')} value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">{tr('Все дети')}</option><option value="present">{tr('Пришли в этот день')}</option>
          <option value="empty">{tr('Ещё не осмотрены')}</option><option value="high">{tr('Температура 37,1 и выше')}</option></select>
        {canWrite && <button type="button" onClick={allClean}><Sparkles size={15}/>{tr('Кожа и рот — чистые у всех пустых')}</button>}
      </div>
      {canWrite && <div className="toolbar healthbulk">
        <span><strong>{tr('Отмечено')}: {shownPicked.length}</strong></span>
        <input className="temp" inputMode="decimal" placeholder="36,6" value={bulk.temp} onChange={e => setBulk({...bulk, temp: e.target.value})} aria-label={tr('Температура тела') + ' — ' + tr('отмеченным')}/>
        <input list="health-skin" maxLength={60} placeholder={tr('Кожа')} value={bulk.skin} onChange={e => setBulk({...bulk, skin: e.target.value})} aria-label={tr('Кожа') + ' — ' + tr('отмеченным')}/>
        <input list="health-mouth" maxLength={60} placeholder={tr('Полость рта')} value={bulk.mouth} onChange={e => setBulk({...bulk, mouth: e.target.value})} aria-label={tr('Полость рта') + ' — ' + tr('отмеченным')}/>
        <button type="button" disabled={!shownPicked.length} onClick={applyBulk}><Check size={15}/>{tr('Записать отмеченным')}</button>
        <small className="muted">{tr('Отметьте детей галочкой, впишите температуру и нажмите «Записать отмеченным», затем «Сохранить».')}</small>
      </div>}
      {error && <p className="debttext health-error" role="alert">{tr(error)}</p>}
      <datalist id="health-skin">{skinWords[lang].map(w => <option key={w} value={w}/>)}</datalist>
      <datalist id="health-mouth">{mouthWords[lang].map(w => <option key={w} value={w}/>)}</datalist>
      <div className="tablewrap"><table className="healthtable"><thead><tr>{canWrite && <th><input type="checkbox" aria-label={tr('Отметить всех')} checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(children.map(c => c.id)))}/></th>}<th>№</th><th>{tr('Ребёнок')}</th><th>{tr('Температура тела')}</th><th>{tr('Кожа')}</th><th>{tr('Полость рта')}</th><th></th></tr></thead>
        <tbody>{children.map((c, i) => {
          const v = value(c), t = parseTemperature(v.temp), saved = healthRecord(s, date, c.id);
          return <tr key={c.id} className={(drafts[c.id] ? 'edited' : '') + (picked.has(c.id) ? ' picked' : '')}>
            {canWrite && <td><input type="checkbox" aria-label={tr('Отметить') + ' ' + c.name} checked={picked.has(c.id)} onChange={() => togglePick(c.id)}/></td>}
            <td>{i + 1}</td>
            <td><strong>{c.name}</strong><small>{s.groups.find(g => g.id === c.groupId)?.name}</small></td>
            <td><input className={'temp' + (t === null ? ' wrong' : t && t >= 37.1 ? ' hot' : '')} inputMode="decimal" placeholder="36,6" disabled={!canWrite} value={v.temp} onChange={e => edit(c, 'temp', e.target.value)} aria-label={tr('Температура тела') + ' ' + c.name}/></td>
            <td><input list="health-skin" maxLength={60} disabled={!canWrite} value={v.skin} onChange={e => edit(c, 'skin', e.target.value)} aria-label={tr('Кожа') + ' ' + c.name}/></td>
            <td><input list="health-mouth" maxLength={60} disabled={!canWrite} value={v.mouth} onChange={e => edit(c, 'mouth', e.target.value)} aria-label={tr('Полость рта') + ' ' + c.name}/></td>
            <td>{drafts[c.id] ? <small className="muted">{tr('не сохранено')}</small> : saved ? <Check size={16} className="goodtext"/> : null}</td>
          </tr>;
        })}</tbody></table>
        {!children.length && <p className="empty muted">{tr('Нет детей по выбранным условиям')}</p>}</div>
    </section>
    <HealthReport s={s} today={today} onExport={onExport}/>
  </>;
}

function HealthReport({s, today, onExport}: {s: State; today: string; onExport: (name: string, rows: string[][]) => void}) {
  const {tr} = useInterface();
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [group, setGroup] = useState('');
  const [child, setChild] = useState('');
  const [query, setQuery] = useState('');
  const list = s.children.filter(c => (!group || c.groupId === group) && (!query.trim() || String(c.name).toLowerCase().includes(query.trim().toLowerCase())));
  const journal = healthJournal(s, {from, to, groupId: group || undefined, childIds: child ? [child] : query.trim() ? list.map(c => c.id) : undefined});
  const words = () => ({
    title: tr('Журнал утреннего медицинского осмотра детей'), name: tr('ФИО воспитанника'), date: tr('Дата'),
    columns: healthColumns.map(c => tr(c)), group: group ? s.groups.find(g => g.id === group)?.name ?? '' : tr('Все группы'),
    period: shortDate(from) + ' — ' + shortDate(to), empty: tr('За выбранный период записей нет.'),
  });
  function print() {
    const w = window.open('', '_blank');
    if (!w) { window.alert(tr('Разрешите всплывающие окна для печати')); return; }
    w.document.open(); w.document.write(journalHtml(journal, words())); w.document.close();
  }
  const preset = (a: string, b: string) => { setFrom(a); setTo(b); };
  const lastMonth = (() => { const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(0); return d.toISOString().slice(0, 10); })();
  return <section className="panel healthreport">
    <div className="panelhead"><div><h3>{tr('Отчёт: журнал медосмотра')}</h3><p>{tr('Как бумажный журнал: по каждой дате температура, кожа и полость рта')}</p></div><FileText size={19}/></div>
    <div className="toolbar reporttools">
      <label className="inline">{tr('с')}<input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)}/></label>
      <label className="inline">{tr('по')}<input type="date" value={to} min={from} max={today} onChange={e => e.target.value && setTo(e.target.value)}/></label>
      <span className="presets">
        <button type="button" className="textbtn" onClick={() => preset(today.slice(0, 8) + '01', today)}>{tr('Этот месяц')}</button>
        <button type="button" className="textbtn" onClick={() => preset(lastMonth.slice(0, 8) + '01', lastMonth)}>{tr('Прошлый месяц')}</button>
      </span>
      <select aria-label={tr('Группа')} value={group} onChange={e => { setGroup(e.target.value); setChild(''); }}><option value="">{tr('Все группы')}</option>{s.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      <div className="search"><Search size={17}/><input placeholder={tr('Имя ребёнка')} value={query} onChange={e => { setQuery(e.target.value); setChild(''); }}/></div>
      <select aria-label={tr('Ребёнок')} value={child} onChange={e => setChild(e.target.value)}><option value="">{tr('Все дети')} ({list.length})</option>{list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
    </div>
    <div className="reporthead"><span>{journal.children.length} {tr('детей')} · {journal.dates.length} {tr('дн.')}</span>
      <button className="primary" type="button" onClick={print}><FileText size={16}/>{tr('Отчёт')} · {tr('Печать / PDF')}</button>
      <button type="button" onClick={() => onExport('medosmotr-' + from + '-' + to + '.csv', journalRows(journal, words()))}><Download size={16}/>{tr('Скачать CSV для Excel')}</button></div>
    {!journal.dates.length && <p className="hint muted">{tr('За выбранный период записей нет.')}</p>}
  </section>;
}
