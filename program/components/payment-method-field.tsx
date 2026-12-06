'use client';

import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { useInterface } from '../lib/language';
import { paymentMethodLabel, paymentMethodList, type State } from '../lib/model';

export function PaymentMethodField({state}:{state:State}) {
  const {tr,language}=useInterface();
  const id=useId();
  const [custom,setCustom]=useState(false);
  const [chosen,setChosen]=useState('');
  const [written,setWritten]=useState('');
  return <div className="payment-method-field">
    <label htmlFor={id}>{tr('Тип оплаты')}<span className="required"> *</span></label>
    {custom
      ? <input id={id} autoFocus name="method" required maxLength={60} value={written}
          placeholder={tr('Название типа оплаты')} onChange={e=>setWritten(e.target.value)}/>
      : <select id={id} name="method" required value={chosen} onChange={e=>setChosen(e.target.value)}>
          <option value="" disabled>{tr('Выберите тип оплаты')}</option>
          {paymentMethodList(state).map(name=><option key={name} value={name}>{paymentMethodLabel(name,language)}</option>)}
        </select>}
    <button className="textbtn payment-method-switch" type="button" onClick={()=>setCustom(!custom)}>
      {!custom&&<Plus size={13}/>} {tr(custom?'Выбрать из списка':'Добавить свой тип')}
    </button>
  </div>;
}
