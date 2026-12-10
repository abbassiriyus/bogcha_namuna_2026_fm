'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useInterface } from '../lib/language';
import type { Row, State } from '../lib/model';

// Choosing a child among hundreds: first the group (or all groups), then pick from the shortened list or type part of
// the name, the parent's name or the phone. Nothing is chosen by itself unless the search leaves exactly one child,
// so a payment never lands on a child nobody picked.
export function ChildPickerField({s, value, onChange}: {s: State; value?: string; onChange?: (id: string) => void}) {
  const {tr} = useInterface();
  const id = useId();
  const start = s.children.find(c => c.id === value);
  const [group, setGroup] = useState<string>(start ? String(start.groupId ?? '') : '');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string>(start ? String(start.id) : '');
  const groupName = (gid: unknown) => s.groups.find(g => g.id === gid)?.name ?? '';
  const list = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean), digits = query.replace(/\D/g, '');
    return s.children
      .filter(c => !group || c.groupId === group)
      .filter(c => {
        if (!words.length) return true;
        const text = [c.name, c.parent].join(' ').toLowerCase();
        return words.every(w => text.includes(w)) || (digits.length >= 4 && String(c.phone ?? '').replace(/\D/g, '').includes(digits));
      })
      .sort((a, b) => (a.status === 'Посещает' ? 0 : 1) - (b.status === 'Посещает' ? 0 : 1) || String(a.name).localeCompare(String(b.name), 'ru'));
  }, [s.children, group, query]);
  const pick = (next: string) => { setChosen(next); onChange?.(next); };
  useEffect(() => {
    if (list.length === 1 && chosen !== list[0].id) pick(String(list[0].id));
    else if (chosen && !list.some(c => c.id === chosen)) pick('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);
  const label = (c: Row) => c.name + (group ? '' : ' — ' + groupName(c.groupId)) + (c.status === 'Посещает' ? '' : ' (' + tr(c.status) + ')');
  return <div className="full childpicker">
    <label htmlFor={id}>{tr('Ребёнок')}<span className="required"> *</span></label>
    <div className="childpickrow">
      <select aria-label={tr('Группа')} value={group} onChange={e => setGroup(e.target.value)}>
        <option value="">{tr('Все группы')}</option>
        {s.groups.map(g => <option key={g.id} value={g.id}>{g.name} ({s.children.filter(c => c.groupId === g.id && c.status === 'Посещает').length})</option>)}
      </select>
      <div className="search"><Search size={16}/><input placeholder={tr('Имя, родитель или телефон')} value={query} onChange={e => setQuery(e.target.value)} aria-label={tr('Поиск ребёнка')}/></div>
    </div>
    <select id={id} name="childId" required value={chosen} onChange={e => pick(e.target.value)}>
      <option value="">{list.length ? tr('Выберите ребёнка') + ' (' + list.length + ')' : tr('Никого не найдено')}</option>
      {list.map(c => <option key={c.id} value={c.id}>{label(c)}</option>)}
    </select>
  </div>;
}
