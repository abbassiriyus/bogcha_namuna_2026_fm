'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useInterface } from '../lib/language';
import { balance, paymentMethodLabel, type Row, type State } from '../lib/model';
import { mergeSplit } from '../lib/cash-sheet';
import { groupDigits } from '../lib/money-input';

// Choosing a child among hundreds in one step (the user, 18.12: «to'lov kiritish oddiyroq bo'lishi kerak, kirita olishmayapti»):
// type part of the name, the parent's name or the phone — the matching children appear as buttons with their group and
// account; one click picks. The chosen child shows the debt and the monthly fee: one click puts either into «Сумма».
// Nothing is chosen by itself, so a payment never lands on a child nobody picked.
// The group buttons came back on 22.12 (the user: «gruppani o'ziga kirganida bor bolalar chiqib kelardi»): a group shows
// all its children at once; the last group is kept on this computer for the next payment.
// The chosen child shows its last payments with the date and the payment type (the user, 24.12: a parent pays half one day and half
// three days later — the cashier must see what was already paid and how), so the same money is not taken twice.
const GROUP_KEY = 'namuna-pay-group';
export function ChildPickerField({s, value, onChange, fill}: {s: State; value?: string; onChange?: (id: string) => void; fill?: boolean}) {
  const {tr, money, language} = useInterface();
  const id = useId();
  const [query, setQuery] = useState('');
  const [group, setGroupState] = useState('');
  useEffect(() => { try { const g = localStorage.getItem(GROUP_KEY) || ''; if (s.groups.some(x => x.id === g)) setGroupState(g); } catch {} }, [s.groups]);
  const setGroup = (g: string) => { setGroupState(g); try { localStorage.setItem(GROUP_KEY, g); } catch {} };
  const [chosen, setChosen] = useState<string>(s.children.some(c => c.id === value) ? String(value) : '');
  const groupName = (gid: unknown) => s.groups.find(g => g.id === gid)?.name ?? '';
  const list = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean), digits = query.replace(/\D/g, '');
    if (!words.length && !group) return [];
    const found = (pool: Row[]) => pool
      .filter(c => !words.length || words.every(w => [c.name, c.parent, groupName(c.groupId)].join(' ').toLowerCase().includes(w)) || (digits.length >= 4 && String(c.phone ?? '').replace(/\D/g, '').includes(digits)))
      .sort((a, b) => (a.status === 'Посещает' ? 0 : 1) - (b.status === 'Посещает' ? 0 : 1) || String(a.name).localeCompare(String(b.name), 'ru'));
    if (group) {
      const inGroup = found(s.children.filter(c => c.groupId === group));
      // a typed name that is not in this group is still looked for in every group
      if (inGroup.length || !words.length) return inGroup;
    }
    return found(s.children).slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.children, query, group]);
  const pick = (next: string) => { setChosen(next); setQuery(''); onChange?.(next); };
  const child = s.children.find(c => c.id === chosen);
  const pays = useMemo(() => !chosen ? [] : mergeSplit(s.ledger.filter(l => l.childId === chosen && l.type === 'payment' && !l.void).slice()
    .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 5), [s.ledger, chosen]);
  const dmy = (d: string) => d.split('-').reverse().join('.');
  const owed = child ? balance(s, child.id) : 0, fee = child ? (Number(child.fee) || 0) - (Number(child.discount) || 0) : 0;
  const put = (e: React.MouseEvent<HTMLButtonElement>, v: number) => {
    const input = e.currentTarget.form?.elements.namedItem('amount');
    if (input instanceof HTMLInputElement) { input.value = groupDigits(v); input.focus(); }
  };
  return <div className="full childpicker">
    <label htmlFor={id}>{tr('Ребёнок')}<span className="required"> *</span></label>
    <input type="hidden" name="childId" value={chosen}/>
    {child ? <div className="childchosen">
      <div><strong>{child.name}</strong><small>{groupName(child.groupId)}{child.parent ? ' · ' + child.parent : ''}</small></div>
      <span className={owed > 0 ? 'debttext' : 'goodtext'}>{owed > 0 ? tr('Долг') + ' ' + money(owed) : owed < 0 ? tr('Аванс') + ' ' + money(-owed) : tr('Долга нет')}</span>
      <button type="button" className="iconbtn" aria-label={tr('Выбрать другого ребёнка')} title={tr('Выбрать другого ребёнка')} onClick={() => pick('')}><X size={16}/></button>
      {fill && <div className="childfill">
        {owed > 0 && <button type="button" className="chip" onClick={e => put(e, owed)}>{tr('Весь долг')}: {money(owed)}</button>}
        {fee > 0 && <button type="button" className="chip" onClick={e => put(e, fee)}>{tr('Плата за сад')}: {money(fee)}</button>}
      </div>}
      <div className="childpays">
        <small>{tr('Последние оплаты')}</small>
        {pays.length ? pays.map(p => <span key={p.id}><b>{dmy(p.date)}</b>{Object.keys(p.parts).filter(m => p.parts[m]).map(m => <em key={m}>{money(p.parts[m])} · {paymentMethodLabel(m, language) || '—'}</em>)}{Object.keys(p.parts).filter(m => p.parts[m]).length > 1 && <strong>= {money(p.amount)}</strong>}</span>)
          : <span className="muted">{tr('оплат не было')}</span>}
      </div>
    </div> : <>
      <div className="groupchips" role="group" aria-label={tr('Группа')}>
        <button type="button" className={'chip' + (group ? '' : ' on')} aria-pressed={!group} onClick={() => setGroup('')}>{tr('Все группы')}</button>
        {s.groups.map(g => <button type="button" key={g.id} className={'chip' + (group === g.id ? ' on' : '')} aria-pressed={group === g.id} onClick={() => setGroup(String(g.id))}>
          {g.name} <small>{s.children.filter(c => c.groupId === g.id && c.status === 'Посещает').length}</small></button>)}
      </div>
      <div className="search"><Search size={16}/><input id={id} autoFocus placeholder={tr(group ? 'Выберите ребёнка ниже или начните писать имя' : 'Начните писать имя ребёнка, родителя или телефон')} value={query} onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (list.length) pick(String(list[0].id)); } }}/></div>
      {/* the form cannot be sent without a child: the hidden field is not checked by the browser, so this one is */}
      <input className="childrequired" tabIndex={-1} aria-hidden="true" required value="" onChange={() => {}} onInvalid={e => (e.target as HTMLInputElement).setCustomValidity(tr('Выберите ребёнка'))}/>
      {list.length > 0 && <div className="childresults">{list.map((c: Row) => { const b = balance(s, c.id); return <button type="button" key={c.id} onClick={() => pick(String(c.id))}>
        <strong>{c.name}</strong><small>{groupName(c.groupId)}{c.status === 'Посещает' ? '' : ' · ' + tr(c.status)}</small>
        <span className={b > 0 ? 'debttext' : 'goodtext'}>{b > 0 ? tr('долг') + ' ' + money(b) : b < 0 ? tr('аванс') + ' ' + money(-b) : ''}</span></button>; })}</div>}
      {(query.trim() || group) && !list.length &&<p className="muted">{tr('Никого не найдено')}</p>}
    </>}
  </div>;
}
