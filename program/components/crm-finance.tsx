'use client';
import {useState} from 'react';
import {Link2} from 'lucide-react';
import {useInterface} from '../lib/language';
import {enrollmentOptions} from '../lib/crm-data';
import type {State} from '../lib/model';
import {SalesDialog,type SalesAction} from './crm-forms';
export function AdvanceLink({s,act,busy}:{s:State;act:SalesAction;busy:boolean}){
 const {tr,money}=useInterface(),[opened,open]=useState(false),[leadId,setLead]=useState(''),[lineId,setLine]=useState(''),[err,error]=useState('');
 const admissions=s.crm?.leads.filter(l=>l.stage==='won'&&!l.mergedInto)??[];
 if(!admissions.length)return null;
 const l=admissions.find(x=>x.id===leadId),payments=l?s.ledger.filter(x=>x.childId===l.childId&&!x.void&&x.type==='payment'&&x.amount>0&&!x.enrollmentId):[];
 return <><button onClick={()=>{open(true);setLead('');setLine('');error('')}}><Link2 size={16}/>{tr('Привязать аванс')}</button>{opened&&<SalesDialog title="Привязать аванс" busy={busy} onClose={()=>open(false)}><form onSubmit={async e=>{e.preventDefault();if(await act('crm.link',{leadId,paymentId:lineId},error))open(false)}}>
 <div className="crm-form-grid"><label className="crm-field full">{tr('Зачисление')}<select required value={leadId} onChange={e=>{setLead(e.target.value);setLine('')}}><option value="">{tr('Выберите ребёнка')}</option>{admissions.map(x=><option key={x.id} value={x.id}>{x.name} · {x.start} · {s.groups.find(g=>g.id===x.groupId)?.name}</option>)}</select></label>
 <label className="crm-field full">{tr('Ранее принятая оплата')}<select required value={lineId} onChange={e=>setLine(e.target.value)}><option value="">{tr('Выберите оплату')}</option>{payments.map(x=><option key={x.id} value={x.id}>{x.date} · {money(x.amount)} {tr('сум')} · {tr(x.method)}</option>)}</select></label>{l&&!payments.length&&<p>{tr('У ребёнка нет непривязанных оплат')}</p>}</div>
 {err&&<p role="alert" className="crm-error">{tr(err)}</p>}<div className="crm-dialog-actions"><button type="button" onClick={()=>open(false)}>{tr('Отмена')}</button><button className="primary" disabled={busy||!lineId}>{tr('Привязать аванс')}</button></div></form></SalesDialog>}</>;
}
export function AdmissionPicker({s,childId}:{s:State;childId:string}){
 const {tr}=useInterface(),options=enrollmentOptions(s,childId);
 if(!options.length)return null;
 return <label>{tr('Период зачисления')}<select name="enrollmentId" key={childId} defaultValue=""><option value="">{tr('По действующему зачислению')}</option>{options.map(l=><option key={l.id} value={l.id}>{l.start} · {s.groups.find(g=>g.id===l.groupId)?.name}</option>)}</select></label>
}
