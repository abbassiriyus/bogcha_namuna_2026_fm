'use client';

import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { useInterface } from '../lib/language';
import { expenseCategoryList, type State } from '../lib/model';

// The kind of an expense ("Аренда", "Продукты", ...): pick one from the list or write a new kind;
// a new kind is kept with the expense and offered in the list from then on.
export function ExpenseCategoryField({state, value}: {state: State; value?: string}) {
  const {tr} = useInterface();
  const id = useId();
  const known = expenseCategoryList(state);
  const [custom, setCustom] = useState(false);
  const [chosen, setChosen] = useState(value && known.includes(value) ? value : known[0]);
  const [written, setWritten] = useState('');
  return <div className="payment-method-field">
    <label htmlFor={id}>{tr('Вид расхода')}<span className="required"> *</span></label>
    {custom
      ? <input id={id} autoFocus required name="category" maxLength={60} value={written}
          placeholder={tr('Название нового вида расхода')} onChange={e => setWritten(e.target.value)}/>
      : <select id={id} name="category" value={chosen} onChange={e => setChosen(e.target.value)}>
          {known.map(name => <option key={name} value={name}>{tr(name)}</option>)}
        </select>}
    <button className="textbtn payment-method-switch" type="button" onClick={() => setCustom(!custom)}>
      {!custom && <Plus size={13}/>} {tr(custom ? 'Выбрать из списка' : 'Добавить новый вид расхода')}
    </button>
  </div>;
}
