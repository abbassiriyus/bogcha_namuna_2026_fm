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

// One payment paid in several ways (half in cash, half by card …): up to four lines of a way and its sum.
// The form fields are part_method_N / part_amount_N; the page turns them into the «parts» of one payment.
export function SplitPaymentField({state,suggested}:{state:State;suggested?:number}) {
  const {tr,language,money}=useInterface();
  const methods=paymentMethodList(state);
  const [rows,setRows]=useState<{method:string;amount:string}[]>(()=>[
    {method:methods[0]??'',amount:suggested?String(Math.round(suggested/2)):''},
    {method:methods[1]??'',amount:suggested?String(suggested-Math.round(suggested/2)):''},
  ]);
  const total=rows.reduce((a,r)=>a+(Number(r.amount)||0),0);
  const change=(i:number,key:'method'|'amount',value:string)=>setRows(list=>list.map((r,k)=>k===i?{...r,[key]:value}:r));
  return <div className="split-payment full">
    <span className="split-title">{tr('Оплата по частям')}</span>
    {rows.map((r,i)=><div className="split-row" key={i}>
      <select name={'part_method_'+i} required value={r.method} onChange={e=>change(i,'method',e.target.value)} aria-label={tr('Тип оплаты')}>
        <option value="" disabled>{tr('Выберите тип оплаты')}</option>
        {methods.map(name=><option key={name} value={name}>{paymentMethodLabel(name,language)}</option>)}
      </select>
      <input type="text" inputMode="numeric" autoComplete="off" className="moneyinput" pattern="[1-9][0-9 ]*" title={tr('Только цифры, например 30 000 000')} required placeholder={tr('Сумма, сум')} value={groupDigits(r.amount)} onChange={e=>change(i,'amount',e.target.value.replace(/\D/g,''))} aria-label={tr('Сумма, сум')}/><input type="hidden" name={'part_amount_'+i} value={r.amount}/>
      {rows.length>2&&<button type="button" className="iconbtn" aria-label={tr('Убрать')} onClick={()=>setRows(list=>list.filter((_,k)=>k!==i))}>✕</button>}
    </div>)}
    <div className="split-foot">{rows.length<4&&<button type="button" className="textbtn" onClick={()=>setRows(list=>[...list,{method:methods.find(m=>!list.some(r=>r.method===m))??'',amount:''}])}><Plus size={13}/> {tr('Ещё один тип оплаты')}</button>}
      <strong>{tr('Итого')}: {money(total)} {tr('сум')}</strong></div>
  </div>;
}
