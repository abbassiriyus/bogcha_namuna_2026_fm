'use client';

import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useInterface } from '../lib/language';
import type { Row, State } from '../lib/model';
import { buildReport, leftChildren, reportKinds, type ReportKind } from '../lib/reports';

const pad = (n: number) => String(n).padStart(2, '0');
const monthBounds = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return { from: month + '-01', to: `${month}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}` };
};
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};

// Reports for any period: pick the report, the dates (and a group), look at it here and download it for Excel.
export function ReportBuilder({s, today, read, onExport}: {
  s: State; today: string; read: (section: string) => boolean;
  onExport: (name: string, headings: string[], rows: (string | number)[][]) => void;
}) {
  const {tr, money, note} = useInterface();
  const allowed = reportKinds.filter(k => k.needs.some(read));
  const [kind, setKind] = useState<ReportKind>(allowed[0]?.id ?? 'attendance');
  const [from, setFrom] = useState(monthBounds(today.slice(0, 7)).from);
  const [to, setTo] = useState(today);
  const [groupId, setGroupId] = useState('');
  if (!allowed.length) return null;
  const meta = allowed.find(k => k.id === kind) ?? allowed[0];
  const stores = new Set([...(read('stock') ? ['food'] : []), ...(read('supplies') ? ['household'] : [])]);
  const report = buildReport(s, meta.id, {from, to: to < from ? from : to, groupId, today}, stores);
  const translate = new Set(report.translate ?? []);
  const notes = new Set(report.notes ?? []);
  const cell = (value: string | number, i: number) => typeof value === 'number' ? money(value) : translate.has(i) ? tr(value) : notes.has(i) ? note({key: 'report', note: value}) : value;
  const period = meta.period ? `${from} — ${to}` : `${tr('на')} ${today}`;
  const usesGroup = ['attendance', 'accounts', 'left'].includes(meta.id);
  const preset = (range: {from: string; to: string}) => { setFrom(range.from); setTo(range.to); };

  function download() {
    const rows = report.rows.map(r => r.map((v, i) => typeof v === 'string' && translate.has(i) ? tr(v) : typeof v === 'string' && notes.has(i) ? note({key: 'report', note: v}) : v));
    if (report.total) rows.push(report.total.map((v, i) => typeof v === 'string' && i === 0 ? tr(v) : v));
    onExport(`namuna-${meta.id}-${meta.period ? from + '_' + to : today}.csv`, report.headings, rows);
  }

  return <section className="panel reportbuilder">
    <div className="panelhead"><div><h3>{tr('Конструктор отчётов')}</h3><p>{tr('Выберите отчёт и период, посмотрите и скачайте для Excel')}</p></div></div>
    <div className="toolbar reporttools">
      <select value={meta.id} onChange={e => setKind(e.target.value as ReportKind)} aria-label={tr('Отчёт')}>
        {allowed.map(k => <option key={k.id} value={k.id}>{tr(k.title)}</option>)}
      </select>
      {meta.period && <>
        <label className="inline">{tr('с')}<input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)}/></label>
        <label className="inline">{tr('по')}<input type="date" value={to} min={from} onChange={e => setTo(e.target.value)}/></label>
        <span className="presets">
          <button type="button" className="textbtn" onClick={() => preset({from: today, to: today})}>{tr('Сегодня')}</button>
          <button type="button" className="textbtn" onClick={() => preset({from: monthBounds(today.slice(0, 7)).from, to: today})}>{tr('Этот месяц')}</button>
          <button type="button" className="textbtn" onClick={() => preset(monthBounds(shiftMonth(today.slice(0, 7), -1)))}>{tr('Прошлый месяц')}</button>
          <button type="button" className="textbtn" onClick={() => preset({from: today.slice(0, 4) + '-01-01', to: today})}>{tr('С начала года')}</button>
        </span>
      </>}
      {usesGroup && <select value={groupId} onChange={e => setGroupId(e.target.value)} aria-label={tr('Группа')}>
        <option value="">{tr('Все группы')}</option>{s.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>}
      <button className="primary" onClick={download} disabled={!report.rows.length}><Download size={16}/>{tr('Скачать CSV для Excel')}</button>
      <button onClick={() => window.print()}><Printer size={16}/>{tr('Печать / PDF')}</button>
    </div>
    <div className="reporthead"><strong>{tr(report.title)}</strong><span>{period}{usesGroup && groupId ? ' · ' + (s.groups.find(g => g.id === groupId)?.name ?? '') : ''} · {report.rows.length} {tr('строк')}</span></div>
    <div className="tablewrap">
      <table>
        <thead><tr>{report.headings.map(h => <th key={h}>{tr(h)}</th>)}</tr></thead>
        <tbody>
          {report.rows.slice(0, 300).map((r, n) => <tr key={n}>{r.map((v, i) => <td key={i}>{cell(v, i)}</td>)}</tr>)}
          {report.total && report.rows.length > 0 && <tr className="totalrow">{report.total.map((v, i) => <td key={i}><strong>{typeof v === 'string' ? tr(v) : money(v)}</strong></td>)}</tr>}
        </tbody>
      </table>
      {!report.rows.length && <p className="muted hint">{tr('За выбранный период данных нет.')}</p>}
      {report.rows.length > 300 && <p className="muted hint">{tr('На экране первые 300 строк — в файле все.')}</p>}
    </div>
  </section>;
}

// Dashboard: children who left with money on their account or with a debt; a click shows who they are.
export function LeftChildren({s, onChild, onRefund}: {s: State; onChild: (child: Row) => void; onRefund?: (child: Row, amount: number) => void}) {
  const {tr, money, short} = useInterface();
  const [open, setOpen] = useState<'' | 'owed' | 'debt'>('');
  const left = leftChildren(s);
  const list = open === 'owed' ? left.owed : open === 'debt' ? left.debt : [];
  return <section className="panel leftchildren">
    <div className="panelhead"><div><h3>{tr('Выбывшие дети: расчёты')}</h3><p>{tr('Нажмите, чтобы увидеть детей')}</p></div></div>
    <div className="usagemetrics">
      <button type="button" className={open === 'owed' ? 'chosen' : ''} onClick={() => setOpen(open === 'owed' ? '' : 'owed')}>
        <span>{tr('Ушли с остатком — мы должны вернуть')}</span><strong className="goodtext">{short(left.owedSum)}<small> {tr('сум')}</small></strong><small>{left.owed.length} {tr('детей')}</small></button>
      <button type="button" className={open === 'debt' ? 'chosen' : ''} onClick={() => setOpen(open === 'debt' ? '' : 'debt')}>
        <span>{tr('Ушли с долгом — должны нам')}</span><strong className={left.debtSum ? 'debttext' : ''}>{short(left.debtSum)}<small> {tr('сум')}</small></strong><small>{left.debt.length} {tr('детей')}</small></button>
    </div>
    {open && !list.length && <p className="muted hint">{tr('Таких детей нет')}</p>}
    {list.length > 0 && <div className="tablewrap"><table>
      <thead><tr><th>{tr('Ребёнок')}</th><th>{tr('Родитель')}</th><th>{tr('Телефон')}</th><th>{tr(open === 'owed' ? 'Остаток (аванс), сум' : 'Долг, сум')}</th><th></th></tr></thead>
      <tbody>{list.map(({child, balance}) => <tr key={child.id}>
        <td><button className="textbtn" type="button" onClick={() => onChild(child)}><strong>{child.name}</strong></button></td>
        <td>{child.parent || '—'}</td><td>{child.phone || '—'}</td>
        <td><span className={balance < 0 ? 'goodtext' : 'debttext'}>{money(Math.abs(balance))}</span></td>
        <td>{balance < 0 && onRefund && <button className="textbtn" type="button" onClick={() => onRefund(child, -balance)}>{tr('Вернуть остаток')}</button>}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
