'use client';

import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { useInterface } from '../lib/language';
import { productGroupKey, productGroupLabel, productGroupList, type State, type Store } from '../lib/model';

// The group of a product ("Моющие средства", "Крупы и мука", ...): pick one of the warehouse's groups or write a new one.
export function ProductGroupField({state, store, value}: {state: State; store: Store; value?: string}) {
  const {tr, language} = useInterface();
  const id = useId();
  const known = productGroupList(state, store);
  const current = value ? known.find(name => productGroupKey(name) === productGroupKey(value)) ?? value : '';
  const groups = current && !known.includes(current) ? [...known, current] : known;
  const [custom, setCustom] = useState(false);
  const [chosen, setChosen] = useState(current);
  const [written, setWritten] = useState('');
  return <div className="payment-method-field">
    <label htmlFor={id}>{tr('Группа товаров')}</label>
    {custom
      ? <input id={id} autoFocus name="category" maxLength={60} value={written}
          placeholder={tr('Название группы товаров')} onChange={e => setWritten(e.target.value)}/>
      : <select id={id} name="category" value={chosen} onChange={e => setChosen(e.target.value)}>
          <option value="">{tr('Без группы')}</option>
          {groups.map(name => <option key={name} value={name}>{productGroupLabel(name, language)}</option>)}
        </select>}
    <button className="textbtn payment-method-switch" type="button" onClick={() => setCustom(!custom)}>
      {!custom && <Plus size={13}/>} {tr(custom ? 'Выбрать из списка' : 'Добавить свою группу')}
    </button>
  </div>;
}
