'use client';

import {groupDigits} from '../lib/money-input';
import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { useInterface } from '../lib/language';
import { paymentMethodLabel, paymentMethodList, type State } from '../lib/model';

// The payment type as big buttons — cash, bank transfer, card (and any own type), cash chosen at the start (the user, 18.12:
// «to'lov kiritish oddiyroq bo'lishi kerak»); «Свой тип» writes a new one.
export function PaymentMethodField({state}:{state:State}) {
  const {tr,language}=useInterface();
  const id=useId();
  const methods=paymentMethodList(state);
  const [custom,setCustom]=useState(false);
  const [chosen,setChosen]=useState(methods[0]??'');
  const [written,setWritten]=useState('');
  return <div className="payment-method-field full">
    <label htmlFor={id}>{tr('Тип оплаты')}<span className="required"> *</span></label>
    {custom
      ? <input id={id} autoFocus name="method" required maxLength={60} value={written}
          placeholder={tr('Название типа оплаты')} onChange={e=>setWritten(e.target.value)}/>
      : <><input type="hidden" name="method" value={chosen}/>
        <div className="methodbtns" role="radiogroup" aria-label={tr('Тип оплаты')}>
          {methods.map(name=><button key={name} id={name===methods[0]?id:undefined} type="button" role="radio" aria-checked={chosen===name} className={chosen===name?'on':''} onClick={()=>setChosen(name)}>{paymentMethodLabel(name,language)}</button>)}
        </div></>}
    <button className="textbtn payment-method-switch" type="button" onClick={()=>setCustom(!custom)}>
      {!custom&&<Plus size={13}/>} {tr(custom?'Выбрать из списка':'Свой тип оплаты')}
    </button>
  </div>;
}

// One payment paid in several ways (cash + card …): one sum box per payment type, side by side, and the total (the user,
// 18.12: «naqd va karta to'lagan holatlarda … to'lov turiga ham 3 ta ustun»). Only the filled boxes become the «parts» of the
// payment: hidden part_method_N / part_amount_N fields, N counted over the filled ones.
export function SplitPaymentField({state,suggested}:{state:State;suggested?:number}) {
  const {tr,language,money}=useInterface();
  const methods=paymentMethodList(state).slice(0,6);
  const [sums,setSums]=useState<Record<string,string>>(()=>suggested?{[methods[0]??'']:String(suggested)}:{});
  const filled=methods.filter(m=>Number(sums[m])>0);
  const total=filled.reduce((a,m)=>a+Number(sums[m]),0);
  return <div className="split-payment full">
    <span className="split-title">{tr('Оплата по частям')}: {tr('впишите сумму под каждым типом оплаты')}</span>
    <div className="split-cols">{methods.map(m=><label key={m}><span>{paymentMethodLabel(m,language)}</span>
      <input type="text" inputMode="numeric" autoComplete="off" className="moneyinput" pattern="[0-9 ]*" title={tr('Только цифры, например 30 000 000')} placeholder="0"
        value={groupDigits(sums[m]??'')} onChange={e=>{const v=e.target.value.replace(/\D/g,'').replace(/^0+/,'');setSums(x=>({...x,[m]:v}));}}/></label>)}</div>
    {filled.slice(0,4).map((m,i)=><span key={m} hidden><input type="hidden" name={'part_method_'+i} value={m}/><input type="hidden" name={'part_amount_'+i} value={sums[m]}/></span>)}
    <div className="split-foot"><strong>{tr('Итого')}: {money(total)} {tr('сум')}</strong>{filled.length>4&&<span className="debttext">{tr('Не больше четырёх типов в одной оплате')}</span>}</div>
  </div>;
}
