'use client';
// «IQ игры» in the program: the teacher picks a child and hands over the tablet or the computer — the child plays, every
// finished game is saved to the child. «Результаты» shows each child's IQ-индекс and abilities, «Аналитика» the groups and
// the kindergarten as a whole, «Программа и сайт» gives the same games as a web page and as a Windows program (exe).
import {useEffect, useMemo, useState} from 'react';
import {Download, Gamepad2, Globe, Search} from 'lucide-react';
import {useInterface} from '../lib/language';
import type {Row, State} from '../lib/model';
import {ABILITIES, GAMES, ageOn, indexWord, latestIq, levelsOf, normsOf, playAge, profileOf, type Ability, type IqRow, type Profile} from '../lib/iq';
import {gameName, ui, type Lang} from '../lib/iq-text';
import {IqPlay, type Played} from './iq/play';

type Props = {
  s: State; today: string; canWrite: boolean;
  act: (type: string, payload: Row, onFailure?: (message: string) => void) => Promise<boolean>;
  onExport: (name: string, rows: string[][]) => void;
};
type Kid = {child: Row; age: number; group: string; p: Profile};
const mean = (v: number[]) => (v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null);
const indexClass = (i: number | null) => 'iqindex' + (i === null ? '' : i >= 110 ? ' high' : i >= 90 ? ' mid' : ' low');
const Bar = ({v, kind}: {v: number | null; kind: Ability}) => v === null ? <span className="muted">—</span> : <span className={'iqbarcell ' + kind}><span><i style={{width: v + '%'}}/></span>{v}</span>;
const dmy = (d: string) => (d.length === 10 ? d.split('-').reverse().join('.') : d ? d.slice(5) + '.' + d.slice(0, 4) : '');

export function IqPage({s, today, canWrite, act, onExport}: Props) {
  const {tr, language} = useInterface();
  const lang: Lang = language === 'ru' ? 'ru' : 'uz';
  const [tab, setTab] = useState<'play' | 'results' | 'stats' | 'app'>('play');
  const [group, setGroup] = useState(''), [query, setQuery] = useState('');
  const [noBirthAge, setNoBirthAge] = useState(5);
  // known: the age comes from the birth date on the card; otherwise the teacher chooses it (also on the children's screen)
  const [player, setPlayer] = useState<{id: string; name: string; age: number; known: boolean} | null>(null);
  const [open, setOpen] = useState('');
  const [files, setFiles] = useState<{exe?: boolean} | null>(null);
  useEffect(() => { fetch('/iq/manifest.json', {cache: 'no-store'}).then(r => (r.ok ? r.json() : {})).then(setFiles).catch(() => setFiles({})); }, []);
  const rows = (s.iq ?? []) as IqRow[];
  const kids = useMemo(() => {
    const latest = latestIq(rows, today), norm = normsOf(latest), played = new Set(rows.map(r => r.childId));
    return s.children.filter(c => c.status === 'Посещает' || played.has(c.id))
      .map((child): Kid => ({child, age: ageOn(child.birth, today), group: s.groups.find(g => g.id === child.groupId)?.name ?? '', p: profileOf(rows, child.id, today, latest, norm)}));
  }, [s.children, s.groups, rows, today]);
  const q = query.trim().toLowerCase();
  const shown = kids.filter(k => (!group || k.child.groupId === group) && (!q || String(k.child.name).toLowerCase().includes(q)));
  const byIndex = [...shown].sort((a, b) => (b.p.index ?? -1) - (a.p.index ?? -1) || String(a.child.name).localeCompare(String(b.child.name)));

  function played(p: Played) {
    if (!player?.id || !canWrite) return; // a guest, or a viewer without the right to save
    const {game, right, wrong, ms, level, lv} = p;
    void act('iq', {childId: player.id, date: today, age: player.age, results: [{game, right, wrong, ms, lv, ...(level === undefined ? {} : {level})}]});
  }
  function exportAll() {
    onExport('iq-natijalar-' + today + '.csv', [[tr('Ребёнок'), tr('Группа'), tr('Возраст'), tr('IQ-индекс'), ...ABILITIES.map(a => ui(lang, a)), ...GAMES.map(g => gameName(lang, g.id)), tr('Игр сыграно'), tr('Последняя игра')],
      ...byIndex.map(k => [String(k.child.name), k.group, k.age ? String(k.age) : '', k.p.index === null ? '' : String(k.p.index), ...ABILITIES.map(a => (k.p.abilities[a] === null ? '' : String(k.p.abilities[a]))),
        ...GAMES.map(g => (k.p.games[g.id] ? String(k.p.games[g.id].score) : '')), String(k.p.plays), dmy(k.p.last)])]);
  }
  const filters = <>
    <select aria-label={tr('Группа')} value={group} onChange={e => setGroup(e.target.value)}><option value="">{tr('Все группы')}</option>{s.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
    <div className="search"><Search size={17}/><input placeholder={tr('Имя ребёнка')} value={query} onChange={e => setQuery(e.target.value)}/></div></>;
  const tabs: [typeof tab, string][] = [['play', 'Играть'], ['results', 'Результаты'], ['stats', 'Аналитика'], ['app', 'Программа и сайт']];

  return <>
    <div className="pagehead"><div><h1>{tr('IQ игры')}</h1><p>{tr('Развивающие игры для детей: память, скорость, внимание, логика. По скорости и точности считается IQ-индекс.')}</p></div>
      <div className="actions">{tab === 'results' && <button onClick={exportAll}><Download size={16}/>{tr('Excel')}</button>}</div></div>
    <section className="panel">
      <div className="toolbar"><div className="tabs">{tabs.map(([id, name]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{tr(name)}</button>)}</div>
        {(tab === 'play' || tab === 'results') && filters}
        {tab === 'play' && <label className="inline">{tr('Возраст, если дата рождения не указана')}<select value={noBirthAge} onChange={e => setNoBirthAge(Number(e.target.value))}>{[3, 4, 5, 6, 7].map(a => <option key={a} value={a}>{a}</option>)}</select></label>}
      </div>

      {tab === 'play' && <>
        <p className="iqnote">{tr('Выберите ребёнка и дайте ему планшет или компьютер. Игры открываются на весь экран; выход — долгим нажатием на «✕». В каждой игре 5 уровней: ребёнок начинает с уровня своего возраста, три звезды открывают следующий.')}{!canWrite && ' ' + tr('У вас только просмотр: результаты игр не сохраняются.')}</p>
        <div className="iqkids">
          <button type="button" className="iqkid guest" onClick={() => setPlayer({id: '', name: tr('Гость'), age: noBirthAge, known: false})}><Gamepad2 size={20}/>{tr('Гость — без сохранения')}</button>
          {shown.filter(k => k.child.status === 'Посещает').map(k => <button type="button" key={k.child.id} className="iqkid" onClick={() => setPlayer({id: k.child.id, name: String(k.child.name), age: playAge(k.age || noBirthAge), known: Boolean(k.age)})}>
            <strong>{k.child.name}</strong><small>{k.group}{k.age ? ` · ${k.age} ${tr('лет')}` : ''}</small>
            <small>{k.p.index !== null ? <span className={indexClass(k.p.index)}>IQ {k.p.index}</span> : k.p.plays ? tr('Игр сыграно') + ': ' + k.p.plays : tr('Ещё не играл')}</small></button>)}
        </div></>}

      {tab === 'results' && <>
        <p className="iqnote">{tr('IQ-индекс — игровой показатель: ребёнок сравнивается с детьми того же возраста (100 — средний уровень, считается по играм за последние 4 месяца минимум в трёх способностях). Это не медицинский тест.')}</p>
        <div className="tablewrap"><table><thead><tr><th>№</th><th>{tr('Ребёнок')}</th><th>{tr('Возраст')}</th><th>{tr('IQ-индекс')}</th>{ABILITIES.map(a => <th key={a}>{ui(lang, a)}</th>)}<th>{tr('Игр сыграно')}</th><th>{tr('Последняя игра')}</th></tr></thead>
          <tbody>{byIndex.map((k, i) => <tr key={k.child.id} onClick={() => setOpen(open === k.child.id ? '' : k.child.id)} style={{cursor: 'pointer'}} className={open === k.child.id ? 'picked' : ''}>
            <td>{i + 1}</td><td><strong>{k.child.name}</strong><small>{k.group}</small></td><td>{k.age || '—'}</td>
            <td>{k.p.index === null ? <span className="muted">—</span> : <><span className={indexClass(k.p.index)}>{k.p.index}</span> <small>{tr(indexWord(k.p.index))}</small></>}</td>
            {ABILITIES.map(a => <td key={a}><Bar v={k.p.abilities[a]} kind={a}/></td>)}<td>{k.p.plays || '—'}</td><td>{dmy(k.p.last) || '—'}</td></tr>)}</tbody></table>
          {!byIndex.length && <p className="empty muted">{tr('Нет детей по выбранным условиям')}</p>}</div>
        {byIndex.filter(k => k.child.id === open).map(k => <div key="detail">
          <div className="panelhead"><div><h3>{k.child.name}</h3><p>{tr('Последний результат в каждой игре (баллы из 100), на каком уровне и сколько раз играл')}</p></div></div>
          <div className="iqdetail">{GAMES.map(g => { const r = k.p.games[g.id], n = rows.filter(x => x.childId === k.child.id && x.game === g.id).reduce((a, x) => a + x.n, 0);
            return <div key={g.id}><span>{g.icon} {gameName(lang, g.id)}</span><span>{r ? <><b>{r.score}</b> <small className="muted">{r.lv ? r.lv + '-' + ui(lang, 'level') + ' · ' : ''}{dmy(r.date)} · {n}×</small></> : n ? <small className="muted">{n}×</small> : <small className="muted">—</small>}</span></div>; })}</div></div>)}
      </>}

      {tab === 'stats' && <Stats s={s} kids={kids} rows={rows} today={today} lang={lang}/>}

      {tab === 'app' && <>
        <p className="iqnote">{tr('Те же игры без входа в программу: как сайт (ссылку можно дать родителям) и как программа для Windows — работает без интернета, результаты хранятся на том компьютере. В CRM сохраняются только игры, сыгранные здесь, во вкладке «Играть».')}</p>
        <div className="iqget">
          <a href="/iq/index.html" target="_blank" rel="noreferrer"><Globe size={18}/>{tr('Открыть игры как сайт')}</a>
          {files?.exe ? <a className="light" href="/iq/NamunaIQ.exe" download><Download size={18}/>{tr('Скачать программу для Windows (exe)')}</a> : files && <span className="muted">{tr('Программа для Windows ещё не собрана на сервере')}</span>}
        </div>
        <p className="iqnote">{tr('При первом запуске Windows может спросить подтверждение («Подробнее» → «Выполнить в любом случае»): программа не подписана. Нужен браузер Edge или Chrome — они есть на любом Windows 10/11.')}</p>
      </>}
    </section>
    {player && <IqPlay name={player.name} age={player.age} lang={lang} levels={levelsOf(rows, player.id, player.age)} onAge={player.known ? undefined : a => setPlayer({...player, age: a})} onPlayed={played} onClose={() => setPlayer(null)}/>}
  </>;
}

function Stats({s, kids, rows, today, lang}: {s: State; kids: Kid[]; rows: IqRow[]; today: string; lang: Lang}) {
  const {tr} = useInterface();
  const active = kids.filter(k => k.child.status === 'Посещает'), tested = active.filter(k => k.p.index !== null);
  const monthAgo = new Date(Date.parse(today) - 30 * 86400e3).toISOString().slice(0, 10);
  const garden = Object.fromEntries(ABILITIES.map(a => [a, mean(active.map(k => k.p.abilities[a]).filter((v): v is number => v !== null))])) as Record<Ability, number | null>;
  const ranked = ABILITIES.filter(a => garden[a] !== null).sort((a, b) => garden[b]! - garden[a]!);
  const groups = s.groups.map(g => { const mine = active.filter(k => k.child.groupId === g.id), t = mine.filter(k => k.p.index !== null);
    return {g, total: mine.length, played: mine.filter(k => k.p.plays).length, index: mean(t.map(k => k.p.index!)), ab: ABILITIES.map(a => mean(mine.map(k => k.p.abilities[a]).filter((v): v is number => v !== null)))}; }).filter(x => x.total);
  // the mean points of all games by month: is the kindergarten getting better
  const months = new Map<string, number[]>();
  for (const r of rows) { const m = r.date.slice(0, 7); months.set(m, [...(months.get(m) ?? []), r.score]); }
  const chart = [...months].sort(([a], [b]) => a.localeCompare(b)).slice(-6).map(([m, v]) => ({m, v: mean(v)!, n: rows.filter(r => r.date.startsWith(m)).reduce((a, r) => a + r.n, 0)}));
  const top = [...tested].sort((a, b) => b.p.index! - a.p.index!).slice(0, 5), low = tested.filter(k => k.p.index! < 85).sort((a, b) => a.p.index! - b.p.index!).slice(0, 8);
  const idle = active.filter(k => !k.p.last || k.p.last < monthAgo).length;
  const name = (k: Kid) => <li key={k.child.id}><span className={indexClass(k.p.index)}>{k.p.index}</span> {k.child.name} <small className="muted">{k.group}</small></li>;
  return <>
    <div className="metricrow">
      <div><span>{tr('Детей с IQ-индексом')}</span><strong>{tested.length} <small>{tr('из')} {active.length}</small></strong></div>
      <div><span>{tr('Средний IQ-индекс сада')}</span><strong>{mean(tested.map(k => k.p.index!)) ?? '—'}</strong></div>
      <div><span>{tr('Игр сыграно за 30 дней')}</span><strong>{rows.filter(r => r.date.length === 10 && r.date >= monthAgo).reduce((a, r) => a + r.n, 0)}</strong></div>
      <div><span>{tr('Не играли 30 дней')}</span><strong>{idle} <small>{tr('детей')}</small></strong></div>
    </div>
    {ranked.length > 1 && <p className="iqnote">{tr('Сильнее всего у детей сада')}: <b>{ui(lang, ranked[0])}</b> ({garden[ranked[0]]}). {tr('Больше занятий нужно')}: <b>{ui(lang, ranked[ranked.length - 1])}</b> ({garden[ranked[ranked.length - 1]]}).</p>}
    <div className="panelhead"><div><h3>{tr('По группам')}</h3><p>{tr('Средние баллы детей группы (из 100) и средний IQ-индекс')}</p></div></div>
    <div className="tablewrap"><table><thead><tr><th>{tr('Группа')}</th><th>{tr('Играли')}</th><th>{tr('IQ-индекс')}</th>{ABILITIES.map(a => <th key={a}>{ui(lang, a)}</th>)}</tr></thead>
      <tbody>{groups.map(x => <tr key={x.g.id}><td><strong>{x.g.name}</strong></td><td>{x.played} {tr('из')} {x.total}</td><td>{x.index === null ? '—' : <span className={indexClass(x.index)}>{x.index}</span>}</td>{ABILITIES.map((a, i) => <td key={a}><Bar v={x.ab[i]} kind={a}/></td>)}</tr>)}</tbody></table></div>
    {chart.length > 0 && <><div className="panelhead"><div><h3>{tr('По месяцам')}</h3><p>{tr('Средний балл всех игр и число сыгранных игр')}</p></div></div>
      <div className="iqmonths">{chart.map(c => <div key={c.m}><b>{c.v}</b><i style={{height: c.v + '%'}}/><small>{c.m.slice(5)}.{c.m.slice(2, 4)} · {c.n}×</small></div>)}</div></>}
    {(top.length > 0 || low.length > 0) && <div className="iqdetail" style={{gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))'}}>
      <section><h4>{tr('Самые высокие результаты')}</h4><ul className="plainlist">{top.map(name)}</ul></section>
      <section><h4>{tr('Нужно больше занятий (индекс ниже 85)')}</h4>{low.length ? <ul className="plainlist">{low.map(name)}</ul> : <p className="muted">{tr('Таких детей нет')}</p>}</section>
    </div>}
    {!rows.length && <p className="empty muted">{tr('Пока никто не играл: откройте вкладку «Играть» и выберите ребёнка')}</p>}
  </>;
}
