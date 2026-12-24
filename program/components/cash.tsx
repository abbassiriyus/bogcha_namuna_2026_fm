'use client';
// «Kassa»: money in (payments from parents) and out (expenses, salaries paid, refunds) for any period — a day, a week, a month or
// any range — by operation, by day, and, for the owner, the children's sheet in the shape of the kindergarten's Excel file:
// per group, what each child is to pay by the days they came, what they paid by each payment method, the debt or the overpayment.
// «Должники» (the user, 24.12: «kassada qarzdorlar bormi yo'qmi ko'rish … to'lov qilish kerak bo'lganlar ko'rinishi kerak»): every child
// whose account is in debt today, the largest first, with the parent's telephone and «Принять оплату» — for the cashier too.
// A payment made on several days (half three days ago, half today — the user, 24.12) shows the child's other payments of that month
// with their payment type under the row; «Операции» and «По дням» filter by group too.
// Every view downloads as an Excel file (.xlsx) or opens as a page to print / save as PDF.
import {useMemo, useState} from 'react';
import {Download, FileText, Minus, Plus, Search, Trash2, Wallet} from 'lucide-react';
import {useInterface} from '../lib/language';
import {balance, paymentMethodLabel, paymentStreams, type Row, type State} from '../lib/model';
import {cashFlow, cashLines, childrenSheet, mergeSplit, methodColumns, paidColumns, paymentsByChild, periods, samePayment, sumRows, type FlowLine, type PeriodName, type SheetGroup, type SheetRow} from '../lib/cash-sheet';
import {docHtml, docXlsx, type Doc, type DocBlock, type DocValue} from '../lib/table-doc';

type View = 'ops' | 'days' | 'debt' | 'sheet';
type Props = {
  s: State; today: string; canTake: boolean; canSpend: boolean; sheet: boolean;
  onPay: () => void; onSpend: () => void; onChild?: (child: Row) => void;
  /** «Принять оплату» of one debtor: the payment window with the child chosen */
  onPayChild?: (childId: string) => void;
  onFile: (name: string, bytes: Uint8Array<ArrayBuffer>) => void; onPrint: (html: string) => void;
  /** the money in the cash desk now, by payment type (all the time, not the period); null — the viewer does not see the whole ledger */
  balances?: {name: string; amount: number}[] | null;
  /** the admin deletes an operation (it is cancelled with a reason: gone from every sum, kept in the change history) */
  onVoid?: (line: Row) => void;
};

// The person who recorded a line: stored on new lines, taken from the change history for older ones.
export function takerOf(s: State, line: Row): string {
  if (line.by) return String(line.by);
  return String(s.audit?.find(a => a.id === line.id)?.actor ?? '');
}
export function takerName(s: State, email: string): string {
  if (!email) return '—';
  if (s.takerNames?.[email]) return s.takerNames[email];
  const member = s.access?.members.find(m => m.email === email);
  const staff = member && s.staff.find(x => x.id === member.staffId);
  if (staff) return staff.name;
  if (/^admin@/.test(email) || email === 'owner') return 'Владелец сада';
  return email.split('@')[0];
}
const operationName: Record<string, string> = {payment: 'Оплата', refund: 'Возврат', expense: 'Расход', salarypay: 'Выплата зарплаты'};
const dmy = (d: string) => d.split('-').reverse().join('.');

export function CashDesk({s, today, canTake, canSpend, sheet, onPay, onSpend, onChild, onPayChild, onFile, onPrint, balances, onVoid}: Props) {
  const {tr, money, language} = useInterface();
  const [view, setView] = useState<View>('ops');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [dir, setDir] = useState<'' | 'in' | 'out'>('');
  const [who, setWho] = useState('');
  const [method, setMethod] = useState('');
  const [kind, setKind] = useState('');
  const [group, setGroup] = useState('');
  const [debtOnly, setDebtOnly] = useState<'' | 'debt' | 'over'>('');
  const [query, setQuery] = useState('');
  const presets = periods(today);
  const pick = (name: PeriodName) => { setFrom(presets[name][0]); setTo(presets[name][1]); };
  const active = (Object.keys(presets) as PeriodName[]).find(n => presets[n][0] === from && presets[n][1] === to);
  const period = from === to ? dmy(from) : dmy(from) + ' – ' + dmy(to);
  const child = (id: string) => s.children.find(c => c.id === id);
  const staffName = (id: string) => s.staff.find(x => x.id === id)?.name;
  const label = (m: string) => paymentMethodLabel(m, language) || '—';
  const q = query.trim().toLowerCase();

  // ---- operations ----
  const lines = useMemo(() => cashLines(s, from, to).map((l): FlowLine => ({...l, taker: takerOf(s, l)}))
    .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0), [s, from, to]);
  const whatOf = (l: Row) => l.childId ? child(l.childId)?.name ?? '—' : l.staffId ? staffName(l.staffId) ?? '—' : tr(l.category || '—');
  const takers = [...new Set(lines.map(l => l.taker))];
  const methods = methodColumns(s, lines).filter(m => lines.some(l => l.methodKey === m));
  const kinds = [...new Set(lines.filter(l => l.dir === 'out').map(l => String(l.category || operationName[l.type])))];
  const inGroup = (l: Row) => !group || Boolean(l.childId) && child(String(l.childId))?.groupId === group;
  const shown = lines.filter(l => inGroup(l) && (!dir || l.dir === dir) && (!who || l.taker === who) && (!method || l.methodKey === method)
    && (!kind || l.dir === 'out' && String(l.category || operationName[l.type]) === kind)
    && (!q || [whatOf(l), l.note, l.category].some(v => String(v ?? '').toLowerCase().includes(q))));
  const flow = cashFlow(shown);
  const inLines = shown.filter(l => l.dir === 'in');
  const grid = new Map<string, Map<string, number>>();
  for (const l of inLines) { const row = grid.get(l.taker) ?? grid.set(l.taker, new Map()).get(l.taker)!; row.set(l.methodKey, (row.get(l.methodKey) ?? 0) + l.amount); }
  const gridMethods = methodColumns(s, inLines).filter(m => paymentStreams.includes(m) || inLines.some(l => l.methodKey === m));
  // income by group (the child's group now) and payment type; payments without a child go to one row of their own
  const byGroup: GroupIncome[] = (() => {
    const m = new Map<string, GroupIncome>();
    for (const l of inLines) {
      const c = l.childId ? child(l.childId) : undefined, id = c ? String(c.groupId || '') : '-';
      const name = c ? s.groups.find(g => g.id === c.groupId)?.name || tr('Без группы') : tr('Без ребёнка');
      const r = m.get(id) ?? m.set(id, {id, name, n: 0, kids: new Set(), by: {}, sum: 0}).get(id)!;
      r.n++; r.sum += l.amount; r.by[l.methodKey] = (r.by[l.methodKey] ?? 0) + l.amount; if (c) r.kids.add(c.id);
    }
    const order = (id: string) => { const i = s.groups.findIndex(g => g.id === id); return i < 0 ? 1e6 + (id === '-' ? 1 : 0) : i; };
    return [...m.values()].sort((a, b) => order(a.id) - order(b.id));
  })();

  // ---- each child's payments (all time), to show the earlier ones of the month with their type ----
  const paysOf = useMemo(() => paymentsByChild(s), [s]);
  const partsText = (p: Row & {parts: Record<string, number>}) => { const k = Object.keys(p.parts).filter(m => p.parts[m]);
    return k.length > 1 ? k.map(m => money(p.parts[m]) + ' ' + label(m)).join(' + ') : money(p.amount) + ' · ' + label(k[0] ?? ''); };
  const payText = (p: Row & {parts: Record<string, number>}) => dmy(p.date) + ' — ' + partsText(p);
  const sameMonthOthers = (l: Row) => l.type !== 'payment' || !l.childId ? [] : (paysOf.get(String(l.childId)) ?? []).filter(p => p.date.slice(0, 7) === l.date.slice(0, 7) && !samePayment(p, l));

  // ---- by day ----
  const dayMethods = methodColumns(s, shown).filter(m => paymentStreams.includes(m) || shown.some(l => l.methodKey === m));

  // ---- children's sheet ----
  const groups = useMemo(() => sheet ? childrenSheet(s, from, to, tr('Без группы')) : [], [s, from, to, sheet, tr]);
  const payCols = paidColumns(s, groups);
  const sheetGroups: SheetGroup[] = groups.filter(g => !group || g.id === group).map(g => {
    const rows = g.rows.filter(r => (!q || String(r.child.name).toLowerCase().includes(q)) && (!debtOnly || (debtOnly === 'debt' ? r.debt > 0 : r.over > 0)));
    return {...g, rows, total: sumRows(rows, g.total.child)};
  }).filter(g => g.rows.length);
  const all = sumRows(sheetGroups.map(g => g.total), {id: '', name: tr('Итого')});

  // ---- debtors: the account today (charges by the days came, or the month), whatever the period chosen ----
  const debtors = useMemo(() => {
    const month = today.slice(0, 7);
    return s.children.map(c => { const all = paysOf.get(String(c.id)) ?? [], now = all.filter(p => p.date.slice(0, 7) === month);
      return {c, debt: balance(s, c.id), pays: now.length ? now : all.slice(0, 1), group: s.groups.find(g => g.id === c.groupId)?.name || tr('Без группы')}; })
      .filter(x => x.debt > 0).sort((a, b) => b.debt - a.debt);
  }, [s, tr, paysOf, today]);
  const debtShown = debtors.filter(x => (!group || x.c.groupId === group) && (!q || [x.c.name, x.c.parent, x.c.phone].some(v => String(v ?? '').toLowerCase().includes(q))));
  const debtSum = debtShown.reduce((v, x) => v + x.debt, 0);
  const debtGroups = s.groups.filter(g => debtors.some(x => x.c.groupId === g.id));
  const lastText = (pays: (Row & {parts: Record<string, number>})[]) => pays.length ? pays.map(payText).join('; ') : tr('оплат не было');

  // ---- what goes to Excel and PDF ----
  const sheetHead = () => [
    [{text: '№', rowspan: 2}, {text: tr('Ребёнок'), rowspan: 2}, {text: tr('Цена дня'), rowspan: 2}, {text: tr('Рабочих дней'), rowspan: 2},
      {text: tr('Пришёл, дней'), rowspan: 2}, {text: tr('Плата за сад'), rowspan: 2}, {text: tr('Не пришёл'), colspan: 2}, {text: tr('Скидка'), rowspan: 2},
      {text: tr('Нужно оплатить'), rowspan: 2}, {text: tr('Оплатили'), colspan: payCols.length + 1}, {text: tr('За период'), colspan: 2}, {text: tr('По счёту на конец периода'), colspan: 2}],
    [{text: tr('Дней')}, {text: tr('Сумма')}, ...payCols.map(m => ({text: label(m)})), {text: tr('Всего')},
      {text: tr('Задолженность')}, {text: tr('Переплата')}, {text: tr('Долг')}, {text: tr('Аванс')}],
  ];
  const sheetCells = (r: SheetRow): DocValue[] => [r.rate || null, r.planned, r.came, r.gross, r.missedDays, r.missedSum, r.discount, r.due,
    ...payCols.map(m => r.paidBy[m] ?? 0), r.paid, r.debt, r.over, r.accountDebt, r.accountOver];
  const sheetWidths = [5, 30, 11, 9, 9, 13, 8, 12, 11, 14, ...payCols.map(() => 13), 14, 13, 13, 13, 13];
  const summaryBlock = (sheetName: string): DocBlock => ({
    sheet: sheetName, caption: tr('Итого по группам'), widths: [26, 9, 11, 15, 15, 15, 15, 15, 15],
    head: [[{text: tr('Группа')}, {text: tr('Детей')}, {text: tr('Пришёл, дней')}, {text: tr('Нужно оплатить')}, {text: tr('Оплачено')},
      {text: tr('Задолженность')}, {text: tr('Переплата')}, {text: tr('Долг по счёту')}, {text: tr('Аванс по счёту')}]],
    rows: sheetGroups.map(g => [g.name, g.rows.length, g.total.came, g.total.due, g.total.paid, g.total.debt, g.total.over, g.total.accountDebt, g.total.accountOver]),
    total: [tr('Итого'), sheetGroups.reduce((v, g) => v + g.rows.length, 0), all.came, all.due, all.paid, all.debt, all.over, all.accountDebt, all.accountOver],
  });
  function doc(): Doc {
    const name = s.settings?.name || 'Namuna Baby';
    if (view === 'sheet') return {
      title: name + ' — ' + tr('Оплата по посещаемости'), sub: tr('Период') + ': ' + period + ' · ' + tr('Сформировано') + ' ' + dmy(today),
      blocks: [
        summaryBlock(tr('Итого')),
        ...sheetGroups.map((g): DocBlock => ({sheet: g.name, caption: g.name, newPage: true, widths: sheetWidths, head: sheetHead(),
          rows: g.rows.map((r, i) => [i + 1, String(r.child.name), ...sheetCells(r)]), total: ['', tr('Итого'), ...sheetCells({...g.total, rate: 0})]})),
      ],
    };
    if (view === 'debt') return {
      title: name + ' — ' + tr('Должники'), sub: tr('Долг по лицевому счёту на') + ' ' + dmy(today) + ' · ' + debtShown.length + ' ' + tr('детей'),
      blocks: [{sheet: tr('Должники'), widths: [5, 30, 18, 24, 18, 22, 15],
        head: [[{text: '№'}, {text: tr('Ребёнок')}, {text: tr('Группа')}, {text: tr('Родитель')}, {text: tr('Телефон')}, {text: tr('Оплаты в этом месяце')}, {text: tr('Долг, сум')}]],
        rows: debtShown.map((x, i) => [i + 1, String(x.c.name) + (x.c.status && x.c.status !== 'Посещает' ? ' (' + tr(x.c.status) + ')' : ''), x.group, String(x.c.parent ?? ''), String(x.c.phone ?? ''), lastText(x.pays), x.debt]),
        total: ['', tr('Итого'), '', '', '', debtShown.length + ' ' + tr('детей'), debtSum]}],
    };
    if (view === 'days') return {
      title: name + ' — ' + tr('Касса по дням'), sub: tr('Период') + ': ' + period,
      blocks: [
        {sheet: tr('По дням'), widths: [12, ...dayMethods.map(() => 14), 15, ...dayMethods.map(() => 14), 15, 15],
          head: [[{text: tr('Дата'), rowspan: 2}, {text: tr('Приход в кассу'), colspan: dayMethods.length + 1}, {text: tr('Расход из кассы'), colspan: dayMethods.length + 1}, {text: tr('Остаток за день'), rowspan: 2}],
            [...dayMethods.map(m => ({text: label(m)})), {text: tr('Всего')}, ...dayMethods.map(m => ({text: label(m)})), {text: tr('Всего')}]],
          rows: flow.days.map(([d, f]) => [dmy(d), ...dayMethods.map(m => f.inBy[m] ?? 0), f.in, ...dayMethods.map(m => f.outBy[m] ?? 0), f.out, f.in - f.out]),
          total: [tr('Итого'), ...dayMethods.map(m => flow.total.inBy[m] ?? 0), flow.total.in, ...dayMethods.map(m => flow.total.outBy[m] ?? 0), flow.total.out, flow.total.in - flow.total.out]},
        {sheet: tr('По дням'), caption: tr('По типам оплаты'), head: [[{text: tr('Тип оплаты')}, {text: tr('Приход в кассу')}, {text: tr('Расход из кассы')}, {text: tr('Остаток')}]],
          rows: dayMethods.map(m => [label(m), flow.total.inBy[m] ?? 0, flow.total.outBy[m] ?? 0, (flow.total.inBy[m] ?? 0) - (flow.total.outBy[m] ?? 0)]),
          total: [tr('Итого'), flow.total.in, flow.total.out, flow.total.in - flow.total.out]},
      ],
    };
    return {
      title: name + ' — ' + tr('Касса'), sub: tr('Период') + ': ' + period,
      blocks: [{sheet: tr('Касса'), widths: [12, 16, 30, 14, 14, 18, 20, 36],
        head: [[{text: tr('Дата')}, {text: tr('Операция')}, {text: tr('Ребёнок / назначение')}, {text: tr('Приход в кассу')}, {text: tr('Расход из кассы')}, {text: tr('Тип оплаты')}, {text: tr('Кто записал')}, {text: tr('Комментарий')}]],
        rows: shown.map(l => [dmy(l.date), tr(operationName[l.type] ?? l.type), whatOf(l), l.dir === 'in' ? l.amount : null, l.dir === 'out' ? l.amount : null, label(l.methodKey), tr(takerName(s, l.taker)), String(l.note ?? '')]),
        total: [tr('Итого'), '', '', flow.total.in, flow.total.out, '', tr('Остаток') + ': ' + money(flow.total.in - flow.total.out), '']},
        {sheet: tr('Касса'), caption: tr('По типам оплаты'), head: [[{text: tr('Тип оплаты')}, {text: tr('Приход в кассу')}, {text: tr('Расход из кассы')}, {text: tr('Остаток')}]],
          rows: dayMethods.map(m => [label(m), flow.total.inBy[m] ?? 0, flow.total.outBy[m] ?? 0, (flow.total.inBy[m] ?? 0) - (flow.total.outBy[m] ?? 0)]),
          total: [tr('Итого'), flow.total.in, flow.total.out, flow.total.in - flow.total.out]},
        ...(byGroup.length ? [{sheet: tr('По группам'), caption: tr('Оплаты по группам'),
          head: [[{text: tr('Группа')}, {text: tr('Детей оплатили')}, {text: tr('Оплат')}, ...gridMethods.map(m => ({text: label(m)})), {text: tr('Всего')}, {text: tr('Доля')}]],
          rows: byGroup.map(g => [g.name, g.kids.size, g.n, ...gridMethods.map(m => g.by[m] ?? 0), g.sum, flow.total.in ? Math.round(g.sum / flow.total.in * 100) + '%' : '']),
          total: [tr('Итого'), byGroup.reduce((v, g) => v + g.kids.size, 0), inLines.length, ...gridMethods.map(m => flow.total.inBy[m] ?? 0), flow.total.in, '100%']} as DocBlock] : []),
      ],
    };
  }
  const fileName = () => 'kassa-' + (view === 'sheet' ? 'bolalar' : view === 'days' ? 'kunlar' : view === 'debt' ? 'qarzdorlar' : 'operatsiyalar') + '-' + from + (from === to ? '' : '_' + to) + '.xlsx';

  const tabs: [View, string][] = [['ops', 'Операции'], ['days', 'По дням'], ['debt', 'Должники'], ...(sheet ? [['sheet', 'Таблица по детям'] as [View, string]] : [])];
  return <>
    <div className="pagehead"><div><h1>{tr('Касса')}</h1><p>{tr('Приход и расход кассы за любой период: кто, когда и сколько')}</p></div>
      <div className="actions">
        <button onClick={() => onFile(fileName(), docXlsx(doc()))}><Download size={16}/>{tr('Скачать Excel')}</button>
        <button onClick={() => onPrint(docHtml(doc()))}><FileText size={16}/>{tr('PDF / печать')}</button>
        {canSpend && <button onClick={onSpend}><Minus size={16}/>{tr('Добавить расход')}</button>}
        {canTake && <button className="primary" onClick={onPay}><Plus size={17}/>{tr('Принять оплату')}</button>}
      </div></div>
    <div className="tabs cashtabs" role="tablist">{tabs.map(([id, name]) => <button key={id} role="tab" aria-selected={view === id} className={view === id ? 'active' : ''} onClick={() => setView(id)}>{tr(name)}{id === 'debt' && debtors.length > 0 && <span className="tabcount">{debtors.length}</span>}</button>)}</div>
    {view !== 'debt' && <div className="toolbar reporttools cashperiod">
      <span className="presets">{([['today', 'Сегодня'], ['yesterday', 'Вчера'], ['week', 'Эта неделя'], ['lastWeek', 'Прошлая неделя'], ['month', 'Этот месяц'], ['lastMonth', 'Прошлый месяц']] as [PeriodName, string][])
        .map(([id, name]) => <button key={id} type="button" className={'chip' + (active === id ? ' active' : '')} onClick={() => pick(id)}>{tr(name)}</button>)}</span>
      <label className="inline">{tr('с')}<input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)}/></label>
      <label className="inline">{tr('по')}<input type="date" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)}/></label>
    </div>}
    {view === 'debt' && <div className="metricrow cashmetrics">
      <div><span>{tr('Должников')}</span><strong className={debtShown.length ? 'debttext' : 'goodtext'}>{debtShown.length} <small>{tr('детей')}</small></strong><small>{tr('на сегодня')}, {dmy(today)}</small></div>
      <div><span>{tr('Общий долг')}</span><strong className={debtSum ? 'debttext' : 'goodtext'}>{money(debtSum)} <small>{tr('сум')}</small></strong><small>{tr('по лицевым счетам')}</small></div>
    </div>}
    {view !== 'sheet' && view !== 'debt' && <CashOverview balances={balances ?? null} flow={flow.total} methods={dayMethods} label={label} out={shown.filter(l => l.dir === 'out')} kindOf={l => String(l.category || operationName[l.type])} ins={inLines.length} period={period} groups={byGroup} groupMethods={gridMethods} />}
    {view === 'sheet' && <div className="metricrow cashmetrics">
      <div><span>{tr('Нужно оплатить по посещаемости')}</span><strong>{money(all.due)} <small>{tr('сум')}</small></strong><small>{all.came} {tr('дн.')}</small></div>
      <div><span>{tr('Оплачено за период')}</span><strong className="goodtext">{money(all.paid)} <small>{tr('сум')}</small></strong></div>
      <div><span>{tr('Задолженность')}</span><strong className="debttext">{money(all.debt)} <small>{tr('сум')}</small></strong><small>{sheetGroups.reduce((v, g) => v + g.rows.filter(r => r.debt > 0).length, 0)} {tr('детей')}</small></div>
      <div><span>{tr('Переплата')}</span><strong className="goodtext">{money(all.over)} <small>{tr('сум')}</small></strong><small>{sheetGroups.reduce((v, g) => v + g.rows.filter(r => r.over > 0).length, 0)} {tr('детей')}</small></div>
    </div>}
    <section className="panel cash">
      <div className="toolbar reporttools">
        {view === 'debt' && <select aria-label={tr('Группа')} value={group} onChange={e => setGroup(e.target.value)}><option value="">{tr('Все группы')}</option>{debtGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>}
        {view !== 'sheet' && view !== 'debt' && <>
          <select aria-label={tr('Группа')} value={group} onChange={e => setGroup(e.target.value)}><option value="">{tr('Все группы')}</option>{s.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <select aria-label={tr('Приход или расход')} value={dir} onChange={e => setDir(e.target.value as '' | 'in' | 'out')}><option value="">{tr('Приход и расход')}</option><option value="in">{tr('Только приход')}</option><option value="out">{tr('Только расход')}</option></select>
          <select aria-label={tr('Кто записал')} value={who} onChange={e => setWho(e.target.value)}><option value="">{tr('Все кассиры')}</option>{takers.map(t => <option key={t} value={t}>{tr(takerName(s, t))}</option>)}</select>
          <select aria-label={tr('Тип оплаты')} value={method} onChange={e => setMethod(e.target.value)}><option value="">{tr('Все типы оплаты')}</option>{methods.map(m => <option key={m} value={m}>{label(m)}</option>)}</select>
          {kinds.length > 0 && <select aria-label={tr('Вид расхода')} value={kind} onChange={e => setKind(e.target.value)}><option value="">{tr('Все виды расходов')}</option>{kinds.map(k => <option key={k} value={k}>{tr(k)}</option>)}</select>}
        </>}
        {view === 'sheet' && <>
          <select aria-label={tr('Группа')} value={group} onChange={e => setGroup(e.target.value)}><option value="">{tr('Все группы')}</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <select aria-label={tr('Задолженность')} value={debtOnly} onChange={e => setDebtOnly(e.target.value as '' | 'debt' | 'over')}><option value="">{tr('Все дети')}</option><option value="debt">{tr('Только с задолженностью')}</option><option value="over">{tr('Только с переплатой')}</option></select>
        </>}
        <div className="search"><Search size={17}/><input placeholder={tr(view === 'sheet' ? 'Имя ребёнка' : view === 'debt' ? 'Имя ребёнка, родитель или телефон' : 'Имя, вид расхода или комментарий')} value={query} onChange={e => setQuery(e.target.value)}/></div>
      </div>

      {view === 'debt' && <div className="tablewrap"><table className="debtors"><thead><tr><th>{tr('Ребёнок')}</th><th>{tr('Группа')}</th><th>{tr('Родитель')}</th><th>{tr('Телефон')}</th><th>{tr('Оплаты в этом месяце')}</th><th>{tr('Долг, сум')}</th>{canTake && onPayChild && <th></th>}</tr></thead>
        <tbody>{debtShown.length === 0 ? <tr><td colSpan={7} className="empty">{tr(debtors.length ? 'Никого не найдено' : 'Должников нет — все оплатили')}</td></tr> : <>
          {debtShown.map(x => <tr key={x.c.id}>
            <td>{onChild ? <button type="button" className="linklike" onClick={() => onChild(x.c)}>{x.c.name}</button> : x.c.name}{x.c.status && x.c.status !== 'Посещает' && <small className="muted"> · {tr(x.c.status)}</small>}</td>
            <td>{x.group}</td><td>{x.c.parent || '—'}</td><td>{x.c.phone ? <a href={'tel:' + String(x.c.phone).replace(/[^+\d]/g, '')}>{x.c.phone}</a> : '—'}</td>
            <td>{x.pays.length ? x.pays.map(p => <small key={p.id} className="paidline">{payText(p)}</small>) : <small className="muted">{tr('оплат не было')}</small>}</td><td className="numeric"><strong className="debttext">{money(x.debt)}</strong></td>
            {canTake && onPayChild && <td><button type="button" className="primary small" onClick={() => onPayChild(x.c.id)}>{tr('Принять оплату')}</button></td>}
          </tr>)}
          <tr className="totalrow"><td>{tr('Итого')}: {debtShown.length} {tr('детей')}</td><td></td><td></td><td></td><td></td><td className="numeric">{money(debtSum)}</td>{canTake && onPayChild && <td></td>}</tr></>}</tbody></table></div>}

      {view === 'ops' && <>
        {grid.size > 0 && <div className="tablewrap cashgrid"><table><thead><tr><th>{tr('Кто принял')}</th>{gridMethods.map(m => <th key={m}>{label(m)}</th>)}<th>{tr('Итого')}</th></tr></thead>
          <tbody>{[...grid].map(([t, row]) => <tr key={t}><td><strong>{tr(takerName(s, t))}</strong></td>{gridMethods.map(m => <td key={m}>{money(row.get(m) ?? 0)}</td>)}<td><strong>{money([...row.values()].reduce((a, b) => a + b, 0))}</strong></td></tr>)}
            <tr className="totalrow"><td>{tr('Итого')}</td>{gridMethods.map(m => <td key={m}>{money(flow.total.inBy[m] ?? 0)}</td>)}<td>{money(flow.total.in)}</td></tr></tbody></table></div>}
        <div className="tablewrap"><table><thead><tr><th>{tr('Дата')}</th><th>{tr('Ребёнок / назначение')}</th>{dayMethods.map(m => <th key={m}>{label(m)}</th>)}<th>{tr('Всего')}</th><th>{tr('Кто записал')}</th><th>{tr('Комментарий')}</th>{onVoid && <th></th>}</tr></thead>
          <tbody>{mergeSplit(shown).map(l => { const c = l.childId ? child(l.childId) : undefined; return <tr key={l.id}>
            <td>{dmy(l.date)}</td>
            <td>{c && onChild ? <button className="textbtn" type="button" onClick={() => onChild(c)}><strong>{c.name}</strong></button> : <strong>{whatOf(l)}</strong>}
              <small>{tr(operationName[l.type] ?? l.type)}</small>
              {sameMonthOthers(l).length > 0 && <small className="paidbefore">{tr('Ещё оплаты в этом месяце')}: {sameMonthOthers(l).map(payText).join('; ')}</small>}</td>
            {dayMethods.map(m => <td key={m} className={'numeric ' + (l.dir === 'out' ? 'debttext' : 'goodtext')}>{l.parts[m] ? (l.dir === 'out' ? '−' : '+') + money(l.parts[m]) : ''}</td>)}
            <td className={'numeric ' + (l.dir === 'out' ? 'debttext' : 'goodtext')}><strong>{l.dir === 'out' ? '−' : '+'}{money(l.amount)}</strong></td>
            <td>{tr(takerName(s, l.taker))}</td><td><small>{l.note}</small></td>{onVoid && <td><button type="button" className="iconbtn dangerbtn" title={tr('Удалить операцию')} aria-label={tr('Удалить операцию')} onClick={() => onVoid(l)}><Trash2 size={15}/></button></td>}</tr>; })}
            {shown.length > 0 && <>
              <tr className="totalrow"><td>{tr('Приход')}</td><td>{mergeSplit(inLines).length} {tr('оплат')}</td>{dayMethods.map(m => <td key={m} className="numeric">{money(flow.total.inBy[m] ?? 0)}</td>)}<td className="numeric">+{money(flow.total.in)}</td><td colSpan={onVoid ? 3 : 2}></td></tr>
              <tr className="totalrow"><td>{tr('Расход')}</td><td>{shown.length - inLines.length} {tr('операций')}</td>{dayMethods.map(m => <td key={m} className="numeric">{money(flow.total.outBy[m] ?? 0)}</td>)}<td className="numeric">−{money(flow.total.out)}</td><td colSpan={onVoid ? 3 : 2}></td></tr>
              <tr className="totalrow"><td>{tr('Итого')}</td><td>{tr('приход минус расход')}</td>{dayMethods.map(m => <td key={m} className="numeric">{money((flow.total.inBy[m] ?? 0) - (flow.total.outBy[m] ?? 0))}</td>)}<td className="numeric">{money(flow.total.in - flow.total.out)}</td><td colSpan={onVoid ? 3 : 2}></td></tr>
            </>}</tbody></table>
          {!shown.length && <p className="empty muted"><Wallet size={16}/> {tr('За выбранный период операций нет')}</p>}</div>
      </>}

      {view === 'days' && <div className="tablewrap"><table className="cashdays"><thead>
        <tr><th rowSpan={2}>{tr('Дата')}</th><th colSpan={dayMethods.length + 1}>{tr('Приход в кассу')}</th><th colSpan={dayMethods.length + 1}>{tr('Расход из кассы')}</th><th rowSpan={2}>{tr('Остаток за день')}</th></tr>
        <tr>{dayMethods.map(m => <th key={'i' + m}>{label(m)}</th>)}<th>{tr('Всего')}</th>{dayMethods.map(m => <th key={'o' + m}>{label(m)}</th>)}<th>{tr('Всего')}</th></tr></thead>
        <tbody>{flow.days.map(([d, f]) => <tr key={d}><td>{dmy(d)}</td>{dayMethods.map(m => <td key={'i' + m} className="numeric">{f.inBy[m] ? money(f.inBy[m]) : ''}</td>)}<td className="numeric goodtext"><strong>{money(f.in)}</strong></td>
          {dayMethods.map(m => <td key={'o' + m} className="numeric">{f.outBy[m] ? money(f.outBy[m]) : ''}</td>)}<td className="numeric debttext"><strong>{money(f.out)}</strong></td><td className="numeric"><strong>{money(f.in - f.out)}</strong></td></tr>)}
          {flow.days.length > 0 && <tr className="totalrow"><td>{tr('Итого')}</td>{dayMethods.map(m => <td key={'i' + m} className="numeric">{money(flow.total.inBy[m] ?? 0)}</td>)}<td className="numeric">{money(flow.total.in)}</td>
            {dayMethods.map(m => <td key={'o' + m} className="numeric">{money(flow.total.outBy[m] ?? 0)}</td>)}<td className="numeric">{money(flow.total.out)}</td><td className="numeric">{money(flow.total.in - flow.total.out)}</td></tr>}</tbody></table>
        {!flow.days.length && <p className="empty muted"><Wallet size={16}/> {tr('За выбранный период операций нет')}</p>}</div>}

      {view === 'sheet' && <>
        {sheetGroups.length > 0 && <div className="tablewrap cashgrid"><table><thead><tr><th>{tr('Группа')}</th><th>{tr('Детей')}</th><th>{tr('Пришёл, дней')}</th><th>{tr('Нужно оплатить')}</th><th>{tr('Оплачено')}</th><th>{tr('Задолженность')}</th><th>{tr('Переплата')}</th><th>{tr('Долг по счёту')}</th><th>{tr('Аванс по счёту')}</th></tr></thead>
          <tbody>{sheetGroups.map(g => <tr key={g.id}><td><button className="textbtn" type="button" onClick={() => setGroup(g.id)}><strong>{g.name}</strong></button></td><td>{g.rows.length}</td><td>{g.total.came}</td><td className="numeric">{money(g.total.due)}</td><td className="numeric">{money(g.total.paid)}</td>
            <td className="numeric debttext">{g.total.debt ? money(g.total.debt) : ''}</td><td className="numeric goodtext">{g.total.over ? money(g.total.over) : ''}</td><td className="numeric">{g.total.accountDebt ? money(g.total.accountDebt) : ''}</td><td className="numeric">{g.total.accountOver ? money(g.total.accountOver) : ''}</td></tr>)}
            <tr className="totalrow"><td>{tr('Итого')}</td><td>{sheetGroups.reduce((v, g) => v + g.rows.length, 0)}</td><td>{all.came}</td><td className="numeric">{money(all.due)}</td><td className="numeric">{money(all.paid)}</td><td className="numeric">{money(all.debt)}</td><td className="numeric">{money(all.over)}</td><td className="numeric">{money(all.accountDebt)}</td><td className="numeric">{money(all.accountOver)}</td></tr></tbody></table></div>}
        {sheetGroups.map(g => <div key={g.id} className="sheetgroup"><h3>{g.name}</h3><div className="tablewrap"><table className="childsheet"><thead>
          {sheetHead().map((row, i) => <tr key={i}>{row.map((h, k) => <th key={k} rowSpan={'rowspan' in h ? h.rowspan : undefined} colSpan={'colspan' in h ? h.colspan : undefined}>{h.text}</th>)}</tr>)}</thead>
          <tbody>{g.rows.map((r, i) => <tr key={r.child.id}><td>{i + 1}</td><td className="name">{onChild ? <button className="textbtn" type="button" onClick={() => onChild(r.child)}>{r.child.name}</button> : r.child.name}</td>
            {sheetCells(r).map((v, k) => <td key={k} className={'numeric' + (k === 10 + payCols.length ? ' debttext' : k === 11 + payCols.length ? ' goodtext' : '')}>{typeof v === 'number' && v ? money(v) : ''}</td>)}</tr>)}
            <tr className="totalrow"><td></td><td>{tr('Итого')}</td>{sheetCells({...g.total, rate: 0}).map((v, k) => <td key={k} className="numeric">{typeof v === 'number' && v ? money(v) : ''}</td>)}</tr></tbody></table></div></div>)}
        {!sheetGroups.length && <p className="empty muted"><Wallet size={16}/> {tr('За выбранный период детей нет')}</p>}
        <p className="hint muted">{tr('«Нужно оплатить» считается по отмеченным дням посещения: цена дня = месячная плата за сад со скидкой / число дней месяца из настроек. «По счёту на конец периода» — весь лицевой счёт ребёнка до последнего дня периода.')}</p>
      </>}
    </section>
  </>;
}

/**
 * The cash desk at a glance (the user, 18.12: «kassadagi statistikalar … to'lov turlari qancha tushum bo'lgani, jadval pastlarida
 * umumiy summalar, qaysi oraliqda qancha to'lov bo'lgan, kassada hozir qancha pul bor, qanchasi qayerga ketgani — umumiy
 * ko'rinish»): the money now by payment type; for the period chosen — in, out and left by payment type with the totals, and where
 * the money went by kind of expense.
 */
type GroupIncome = {id: string; name: string; n: number; kids: Set<string>; by: Record<string, number>; sum: number};
function CashOverview({balances, flow, methods, label, out, kindOf, ins, period, groups, groupMethods}: {
  groups: GroupIncome[]; groupMethods: string[];
  balances: {name: string; amount: number}[] | null; flow: {in: number; out: number; inBy: Record<string, number>; outBy: Record<string, number>};
  methods: string[]; label: (m: string) => string; out: FlowLine[]; kindOf: (l: FlowLine) => string; ins: number; period: string;
}) {
  const {tr, money, language} = useInterface();
  const now = balances ? balances.filter(b => b.amount) : null;
  const nowTotal = now ? now.reduce((a, b) => a + b.amount, 0) : 0;
  const kinds = [...out.reduce((m, l) => { const k = kindOf(l); const v = m.get(k) ?? {n: 0, sum: 0}; v.n++; v.sum += Number(l.amount || 0); return m.set(k, v); }, new Map<string, {n: number; sum: number}>())].sort((a, b) => b[1].sum - a[1].sum);
  const pct = (v: number, of: number) => of ? Math.round((v / of) * 100) + '%' : '—';
  return <div className="cashov">
    <div className="metricrow cashmetrics">
      {now && <div className="cashnow"><span>{tr('Сейчас в кассе')}</span><strong>{money(nowTotal)} <small>{tr('сум')}</small></strong><small>{now.map(b => (paymentMethodLabel(b.name, language) || tr('Тип не указан')) + ' ' + money(b.amount)).join(' · ') || tr('пусто')}</small></div>}
      <div><span>{tr('Приход за период')}</span><strong className="goodtext">{money(flow.in)} <small>{tr('сум')}</small></strong><small>{period} · {ins} {tr('оплат')}</small></div>
      <div><span>{tr('Расход за период')}</span><strong className="debttext">{money(flow.out)} <small>{tr('сум')}</small></strong><small>{out.length} {tr('операций')}</small></div>
      <div><span>{tr('Остаток за период')}</span><strong>{money(flow.in - flow.out)} <small>{tr('сум')}</small></strong><small>{tr('приход минус расход')}</small></div>
    </div>
    <div className="cashov-grid">
      <section className="panel"><div className="panelhead"><h3>{tr('По типам оплаты')}</h3><p>{period}</p></div>
        <div className="tablewrap"><table className="cashov-table"><thead><tr><th>{tr('Тип оплаты')}</th><th>{tr('Приход')}</th><th>{tr('Расход')}</th><th>{tr('Остаток')}</th>{now && <th>{tr('Сейчас в кассе')}</th>}</tr></thead>
          <tbody>{methods.map(m => { const b = now?.find(x => x.name && label(x.name) === label(m)); return <tr key={m}><td><strong>{label(m)}</strong></td><td className="goodtext">{money(flow.inBy[m] ?? 0)}</td><td className="debttext">{money(flow.outBy[m] ?? 0)}</td><td>{money((flow.inBy[m] ?? 0) - (flow.outBy[m] ?? 0))}</td>{now && <td>{money(b?.amount ?? 0)}</td>}</tr>; })}
            <tr className="totalrow"><td>{tr('Итого')}</td><td>{money(flow.in)}</td><td>{money(flow.out)}</td><td>{money(flow.in - flow.out)}</td>{now && <td>{money(nowTotal)}</td>}</tr></tbody></table>
          {!methods.length && <p className="empty muted">{tr('За выбранный период операций нет')}</p>}</div>
      </section>
      <section className="panel"><div className="panelhead"><h3>{tr('Куда ушли деньги')}</h3><p>{period}</p></div>
        <div className="tablewrap"><table className="cashov-table"><thead><tr><th>{tr('На что')}</th><th>{tr('Операций')}</th><th>{tr('Сумма, сум')}</th><th>{tr('Доля')}</th></tr></thead>
          <tbody>{kinds.map(([k, v]) => <tr key={k}><td><strong>{tr(k)}</strong></td><td>{v.n}</td><td className="debttext">{money(v.sum)}</td><td>{pct(v.sum, flow.out)}</td></tr>)}
            {kinds.length > 0 && <tr className="totalrow"><td>{tr('Итого')}</td><td>{out.length}</td><td>{money(flow.out)}</td><td>100%</td></tr>}</tbody></table>
          {!kinds.length && <p className="empty muted">{tr('За выбранный период расходов нет')}</p>}</div>
      </section>
      <section className="panel cashov-wide"><div className="panelhead"><h3>{tr('Оплаты по группам')}</h3><p>{period} · {tr('сколько оплатили родители каждой группы и какими типами оплаты')}</p></div>
        <div className="tablewrap"><table className="cashov-table"><thead><tr><th>{tr('Группа')}</th><th>{tr('Детей оплатили')}</th><th>{tr('Оплат')}</th>{groupMethods.map(m => <th key={m}>{label(m)}</th>)}<th>{tr('Всего')}</th><th>{tr('Доля')}</th></tr></thead>
          <tbody>{groups.map(g => <tr key={g.id}><td><strong>{g.name}</strong></td><td>{g.kids.size || ''}</td><td>{g.n}</td>{groupMethods.map(m => <td key={m}>{g.by[m] ? money(g.by[m]) : ''}</td>)}<td className="goodtext"><strong>{money(g.sum)}</strong></td><td>{pct(g.sum, flow.in)}</td></tr>)}
            {groups.length > 0 && <tr className="totalrow"><td>{tr('Итого')}</td><td>{groups.reduce((v, g) => v + g.kids.size, 0)}</td><td>{groups.reduce((v, g) => v + g.n, 0)}</td>{groupMethods.map(m => <td key={m}>{money(flow.inBy[m] ?? 0)}</td>)}<td>{money(flow.in)}</td><td>100%</td></tr>}</tbody></table>
          {!groups.length && <p className="empty muted">{tr('За выбранный период оплат нет')}</p>}</div>
      </section>
    </div>
  </div>;
}
