'use client';
import {groupDigits} from '../lib/money-input';
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {Check,X} from 'lucide-react';
import {useInterface} from '../lib/language';
import type {Row,State} from '../lib/model';
import type {Viewer} from '../lib/roles';
import {activeStage,afterWorkdays,blankCrm,directory,fold,localNow,normalizePhone,ownerKey,reasons,sameContact,shiftDay,sources,staffKey,stageNames,visitKinds,workDue,type Lead,type Stage,type Visit} from '../lib/crm-data';
export type SalesAction=(op:string,payload:Row,onError?:(error:string)=>void)=>Promise<boolean>;
export type SalesFormSpec={kind:'create'|'edit'|'activity'|'task'|'book'|'result'|'decision'|'stage'|'enroll'|'merge'|'reopen'|'settings';leadId?:string;visitId?:string;taskId?:string;stage?:Stage;groupId?:string;result?:string};
export function SalesDialog({title,onClose,busy,children,wide=false}:{title:string;onClose:()=>void;busy?:boolean;children:ReactNode;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null),{tr}=useInterface();
 useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[]);
 return <dialog ref={ref} className={'crm-dialog'+(wide?' wide':'')} aria-label={tr(title)} onCancel={e=>{e.preventDefault();if(!busy)onClose()}}>
  <header><h2>{tr(title)}</h2><button className="iconbtn" type="button" disabled={busy} onClick={onClose} aria-label={tr('Закрыть')}><X size={20}/></button></header>{children}
 </dialog>;
}
const formTitles={create:'Новая заявка',edit:'Изменить заявку',activity:'Записать контакт',task:'Следующее действие',book:'Записать на визит',result:'Результат визита',decision:'Решение семьи',stage:'Изменить этап',enroll:'Зачислить ребёнка',merge:'Объединить дубли',reopen:'Вернуть в работу',settings:'График и сроки'};
type Option=string|[string,string];
export function SalesForm({spec,s,viewer,act,busy,close,openLead,waitlist}:{spec:SalesFormSpec;s:State;viewer:Viewer;act:SalesAction;busy:boolean;close:()=>void;openLead:(id:string)=>void;waitlist:(id:string,groupId:string)=>void}){
 const {tr}=useInterface(),c=s.crm??blankCrm(),k=spec.kind,l=c.leads.find(l=>l.id===spec.leadId),v=c.visits.find(v=>v.id===spec.visitId),now=localNow(),day=now.slice(0,10),people=directory(s);
 const [err,setErr]=useState(''),[saving,setSaving]=useState(false);
 const [val,set]=useState<Row>(()=>{
  const schedule=c.schedule,common:Row={parent:l?.parent??'',name:l?.name??'',birth:l?.birth??'',age:l?.age??'',phone:l?.phone??'',messenger:l?.messenger??'',language:l?.language||'Русский',groupId:spec.groupId||v?.groupId||l?.groupId||'',desired:l?.desired??'',source:l?.source||sources[0],owner:l?.owner||staffKey(viewer),next:'Связаться с родителем',due:afterWorkdays(now,schedule),stage:spec.stage||'paper'};
  if(k==='stage'&&spec.stage==='wait')common.due=shiftDay(day,schedule.waitDays)+'T'+schedule.close;
  return {...common,kind:k==='activity'?'Звонок':(v?.kind||'trial'),result:k==='activity'?'Связались':spec.result||'came',decision:'Готовы оформляться',reason:'',note:spec.stage==='wait'?'Нет места':'',date:v?.date||day,time:v?.time||'09:00',host:v?.host||ownerKey,plan:'Месячный',fee:'',discount:0,start:l?.desired||day,childId:'',open:schedule.open,close:schedule.close,days:schedule.days,minutes:schedule.minutes,followDays:schedule.followDays,waitDays:schedule.waitDays,holidays:schedule.holidays.join(', ')};
 });
 const pending=busy||saving,update=(key:string,value:unknown)=>set(old=>{const next={...old,[key]:value};if((key==='stage'&&value==='wait')||(key==='decision'&&value==='Ждут места'))next.due=shiftDay(day,c.schedule.waitDays)+'T'+c.schedule.close;return next});const admin=viewer.kind==='admin';
 const groups=s.groups.map(g=>[g.id,g.name] as [string,string]);
 const owners=people.filter(p=>p.sales).map(p=>[p.id,p.name] as [string,string]);
 function field(key:string,label:string,type='text',required=false,options?:Option[],full=false){
  return <label className={'crm-field'+(full?' full':'')} key={key}><span>{tr(label)}{required&&<b aria-hidden="true"> *</b>}</span>
   {options?<select value={val[key]??''} required={required} onChange={e=>update(key,e.target.value)}>{options.map(opt=>{const [id,name]=Array.isArray(opt)?opt:[opt,opt];return <option key={id} value={id}>{tr(name)}</option>})}</select>
   :type==='textarea'?<textarea rows={2} required={required} value={val[key]??''} maxLength={1000} onChange={e=>update(key,e.target.value)}/>
   :type==='money'?<input type="text" inputMode="numeric" autoComplete="off" className="moneyinput" pattern="[0-9 ]*" title={tr('Только цифры, например 30 000 000')} required={required} value={groupDigits(val[key]??'')} onChange={e=>update(key,e.target.value.replace(/\D/g,''))}/>
   :<input type={type} required={required} value={val[key]??''} min={type==='number'?0:undefined} max={key==='birth'?day:undefined} maxLength={key==='age'?20:250} onChange={e=>update(key,e.target.value)}/>}</label>;
 }
 const blank=(label:string):[string,string]=>['',label];
 const duplicates=(k==='create'||k==='merge')?c.leads.filter(x=>!x.mergedInto&&x.id!==l?.id&&(k==='merge'?x.stage!=='won':activeStage(x.stage))&&sameContact(x,{phone:val.phone,messenger:val.messenger})):[];
 const childCandidates=(c.candidateCards??s.children).filter(x=>x.status!=='Посещает'&&(x.phone&&normalizePhone(x.phone)===normalizePhone(val.phone)||x.name&&fold(x.name)===fold(val.name)&&x.birth===val.birth||x.forLeads?.includes(l?.id)));
 const selectedStage=k==='decision'?({'Ждут места':'wait','Отказались':'lost','Думают':'visited','Готовы оформляться':'paper'} as Record<string,string>)[val.decision]:val.stage;
 const lostFields=selectedStage==='lost',waitFields=selectedStage==='wait',needDue=!lostFields;
 async function save(e:FormEvent){
  e.preventDefault();if(pending)return;setErr('');setSaving(true);
  const p:Row={...val,leadId:l?.id,visitId:v?.id,taskId:spec.taskId};
  if(k==='enroll'){p.fee=Number(val.fee);p.discount=Number(val.discount)}
  if(k==='activity'&&val.result==='Нет ответа'&&val.next==='Связаться с родителем')delete p.next;
  if(k==='result')p.status=val.result;
  if(k==='settings'){for(const n of ['minutes','followDays','waitDays'])p[n]=Number(val[n]);p.holidays=String(val.holidays).split(/[,\s]+/).filter(Boolean)}
  try{if(await act('crm.'+k,p,setErr))close()}finally{setSaving(false)}
 }
 const title=k==='book'&&v?'Перенести визит':formTitles[k];
 return <SalesDialog title={title} onClose={close} busy={pending}><form onSubmit={save}>
  {l&&<p className="crm-form-context">{l.name||l.parent}{l.name&&l.parent?' · '+l.parent:''}</p>}
  <div className="crm-form-grid">
  {(k==='create'||k==='edit')&&<>
   {field('parent','Родитель или контакт','text',true)}{field('name','Имя ребёнка')}
   {field('phone','Телефон родителя','tel')}{field('messenger','Контакт в мессенджере')}
   {field('source','Первичный источник','text',true,admin||!l?sources:[l.source])}{field('language','Язык общения','text',false,['Русский','O‘zbekcha'])}
   {field('groupId','Желаемая группа','text',false,[blank('Пока не выбрана'),...groups])}{field('desired','Желаемая дата начала','date')}
   {field('age','Возраст ребёнка')}{field('birth','Дата рождения','date')}
   {admin&&field('owner','Ответственный','text',true,owners)}{l&&l.source!==val.source&&field('reason','Причина изменения источника','text',true)}
   {duplicates.length>0&&<div className="crm-match full"><strong>{tr('Есть заявки с таким контактом')}</strong>{duplicates.map(x=><button type="button" className="textbtn" key={x.id} onClick={()=>openLead(x.id)}>{x.name||x.parent} · {tr(stageNames[x.stage])}</button>)}<label><input type="checkbox" checked={Boolean(val.separate)} onChange={e=>update('separate',e.target.checked)}/>{tr('Создать отдельную заявку на ребёнка')}</label></div>}
  </>}
  {k==='activity'&&<>{field('kind','Вид контакта','text',true,['Звонок','Сообщение','Личная встреча','Заметка'])}{field('result','Результат контакта','text',true,val.kind==='Заметка'?['Записано','Связались','Нет ответа']:['Связались','Нет ответа','Записано'])}{field('note','Договорённость или заметка','textarea',val.kind==='Заметка',undefined,true)}{field('next','Следующее действие','text',true)}{field('due','Срок','datetime-local',true)}</>}
  {k==='task'&&<>{field('next','Следующее действие','text',true)}{field('due','Срок','datetime-local',true)}</>}
  {k==='book'&&<>
   {(!l?.name)&&field('name','Имя ребёнка','text',true)}{(!l?.age&&!l?.birth)&&field('age','Возраст ребёнка','text',true)}{!l?.phone&&field('phone','Телефон родителя','tel',true)}
   {!groups.length&&<p className="crm-info full">{tr('Сначала добавьте группу в разделе «Группы».')}</p>}
   {field('kind','Вид визита','text',true,Object.entries(visitKinds))}{field('groupId','Группа','text',true,[blank('Выберите группу'),...groups])}
   {field('date','Дата визита','date',true)}{field('time','Время','time',true)}{field('host','Кто встречает','text',true,people.filter(p=>p.host&&(p.id===ownerKey||p.groups?.includes(val.groupId))).map(p=>[p.id,p.name]))}
   {v&&field('reason','Причина переноса','text',true)}{field('note','Комментарий для встречи','textarea',false,undefined,true)}{val.kind==='trial'&&<p className="crm-info full">{tr('Пробный день — 0 сум. Явку отмечают после прихода ребёнка.')}</p>}
  </>}
  {k==='result'&&<>{field('result','Результат визита','text',true,[['came','Состоялся'],['missed','Неявка'],['cancelled','Отменён'],['planned','Запланирован']])}{field('note','Комментарий','textarea',false,undefined,true)}</>}
  {(k==='stage'||k==='decision')&&<>
   {k==='decision'?field('decision','Решение семьи','text',true,['Готовы оформляться','Думают','Ждут места','Отказались']):field('stage','Этап','text',true,(['paper','wait','lost',...(l?.firstContact||l?.stage==='wait'?['contact']:[])] as Stage[]).map(id=>[id,stageNames[id]]))}
   {waitFields&&field('groupId','Желаемая группа','text',true,[blank('Выберите группу'),...groups])}
   {lostFields&&field('reason','Причина отказа','text',true,[blank('Выберите причину'),...reasons])}
   {field('note',waitFields?'Причина ожидания':'Комментарий','textarea',waitFields||val.reason==='Другое',undefined,true)}
   {needDue&&<>{!waitFields&&field('next','Следующее действие','text',true)}{field('due','Срок следующего контакта','datetime-local',true)}</>}
  </>}
  {k==='enroll'&&<>
   {field('name','ФИО ребёнка','text',true)}{field('birth','Дата рождения','date',true)}
   {field('parent','Родитель / законный представитель','text',true)}{field('phone','Телефон родителя','tel',true)}
   {field('childId','Карточка ребёнка','text',false,[blank('Создать карточку при зачислении'),...childCandidates.map(x=>[x.id,x.name+' · '+x.birth] as [string,string])],true)}
   {field('groupId','Группа','text',true,[blank('Выберите группу'),...groups])}{field('start','Дата поступления','date',true)}
   {field('plan','Тип платы за сад','text',true,['Месячный','За день'])}{field('fee','Плата за сад, сум','money',true)}{field('discount','Скидка, сум','money',true)}
  </>}
  {k==='merge'&&field('duplicateId','Заявка для объединения','text',true,[blank('Выберите заявку'),...duplicates.map(d=>[d.id,(d.name||d.parent)+' · '+d.created.replace('T',' ')] as [string,string])],true)}
  {k==='reopen'&&field('note','Причина возврата','textarea',true,undefined,true)}
  {k==='settings'&&<><fieldset className="crm-week full"><legend>{tr('Рабочие дни')}</legend>{['Вс','Пн','Вт','Ср','Чт','Пт','Сб'].map((d,i)=><label key={d}><input type="checkbox" checked={val.days.includes(i)} onChange={e=>update('days',e.target.checked?[...val.days,i]:val.days.filter((n:number)=>n!==i))}/>{tr(d)}</label>)}</fieldset>
   {field('open','Начало рабочего дня','time',true)}{field('close','Конец рабочего дня','time',true)}{field('minutes','Первый ответ, рабочих минут','number',true)}{field('followDays','После визита, рабочих дней','number',true)}
   {field('waitDays','Проверка мест, дней','number',true)}{field('holidays','Выходные даты через запятую (ГГГГ-ММ-ДД)','textarea',false,undefined,true)}</>}
  </div>
  {err&&<p className="crm-error" role="alert">{tr(err)} {k==='enroll'&&err==='В группе нет свободных мест'&&l&&(admin||viewer.rights.crm==='edit')&&<button type="button" onClick={()=>waitlist(l.id,val.groupId)}>{tr('В лист ожидания')}</button>}</p>}
  <div className="crm-dialog-actions"><button type="button" disabled={pending} onClick={close}>{tr('Отмена')}</button><button type="submit" className="primary" disabled={pending}><Check size={16}/>{tr(pending?'Сохраняем…':k==='enroll'?'Зачислить':k==='book'?'Сохранить визит':k==='create'?'Создать заявку':'Сохранить')}</button></div>
 </form></SalesDialog>
}
