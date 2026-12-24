'use client';
import {useEffect,useMemo,useState} from 'react';
import {BookUser,CalendarDays,ChartNoAxesColumn,Check,ChevronLeft,ChevronRight,ClipboardList,Clock3,Columns3,Gauge,History,Inbox,Phone,Plus,Search,Settings2,Sprout,Target,Users,type LucideIcon} from 'lucide-react';
import {useInterface} from '../lib/language';
import {paymentMethodLabel,type State} from '../lib/model';
import {mayRead,mayWrite,type Viewer} from '../lib/roles';
import {activeStage,blankCrm,directory,firstPayment,localNow,nextTask,normalizePhone,paidDate,resultNames,shiftDay,sources,staffKey,stageNames,stages,visitKinds,type Lead,type Stage,type Visit} from '../lib/crm-data';
import {SalesDialog,SalesForm,type SalesAction,type SalesFormSpec} from './crm-forms';
import {SalesReport} from './crm-report';
import {TrialStats} from './trial-stats';
import {Rnp} from './rnp';
import {CallCard,ScoreMark} from './calls';
import {callText} from '../lib/calls-text';
import {Contacts,CrmMenu,DealBoard,Desk,Events,Head,Seg,Staff,TaskBoard,leadFacts,type Ctx} from './crm-views';
type Tab='desk'|'board'|'tasks'|'contacts'|'calendar'|'report'|'trials'|'rnp'|'staff'|'events';
type Props={s:State;viewer:Viewer;act:SalesAction;busy:boolean;/** a lead to show at once (opened from a call) */focus?:string;/** opens the calls of the audio analytics section, when the viewer may see it */toCalls?:()=>void;/** the section to open first (the bell leads to «Задачи») */section?:string};
export function SalesDesk({s,viewer,act,busy,focus,toCalls,section}:Props){
 const {tr,locale,money,language}=useInterface(),c=s.crm??blankCrm(),admin=viewer.kind==='admin',read=(k:string)=>mayRead(viewer,k),write=(k:string)=>mayWrite(viewer,k);
 const sales=read('crm')||read('crmEnroll'),calendar=sales||read('crmVisits'),analysis=read('crmReports');
 const [tab,tabSet]=useState<Tab>((section as Tab)||(sales?'board':calendar?'calendar':'report')),[mode,setMode]=useState<'board'|'list'>('board'),[form,setForm]=useState<SalesFormSpec|null>(null),[detail,setDetail]=useState(focus??''),[call,setCall]=useState('');
 const [q,setQ]=useState(''),[source,setSource]=useState(''),[group,setGroup]=useState(''),[owner,setOwner]=useState(''),[mine,setMine]=useState(false),[noTask,setNoTask]=useState(false),[overdue,setOverdue]=useState(false);
 const [now,setNow]=useState(localNow),day=now.slice(0,10),[date,setDate]=useState(day);
 useEffect(()=>{const t=setInterval(()=>setNow(localNow()),30000);return()=>clearInterval(t)},[]);
 const people=directory(s),me=staffKey(viewer),facts=useMemo(()=>leadFacts(c),[c]);
 const name=(id:string)=>tr(people.find(p=>p.id===id)?.name??(id===me?viewer.name:'—')),gn=(id:string)=>s.groups.find(g=>g.id===id)?.name??'—';
 const stamp=(v:string)=>v&&language==='uz'?Number(v.slice(8,10))+' '+['yan','fev','mar','apr','may','iyn','iyl','avg','sen','okt','noy','dek'][Number(v.slice(5,7))-1]+', '+v.slice(11):v?new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'}).format(new Date(v+'Z')):'—';
 const owned=c.leads.filter(l=>!l.mergedInto&&(admin||sales&&l.owner===me));
 const ownIds=new Set(owned.map(l=>l.id)),allTasks=c.tasks.filter(t=>!t.done&&ownIds.has(t.leadId)).sort((a,b)=>a.due.localeCompare(b.due));
 const allVisits=c.visits.filter(v=>admin||ownIds.has(v.leadId)||read('crmVisits')&&v.host===me&&viewer.groupIds?.includes(v.groupId));
 const visible=owned.filter(l=>(!source||source===l.source)&&(!owner||owner===l.owner)&&(!group||group===l.groupId)&&(!mine||l.owner===me)&&(!noTask||activeStage(l.stage)&&!allTasks.some(t=>t.leadId===l.id))&&(!overdue||allTasks.some(t=>t.leadId===l.id&&t.due<now))&&(!q||(l.name+' '+l.parent+' '+l.phone+' '+l.messenger).toLowerCase().includes(q.toLowerCase())||q.replace(/\D/g,'').length>=3&&normalizePhone(l.phone).includes(q.replace(/\D/g,'')))).sort((a,b)=>b.changed.localeCompare(a.changed));
 const lead=c.leads.find(l=>l.id===detail&&!l.mergedInto);
 const canEdit=(l:Lead)=>write('crm')&&(admin||l.owner===me);
 const openForm=(kind:SalesFormSpec['kind'],l?:Lead,extra:Partial<SalesFormSpec>={})=>setForm({kind,leadId:l?.id,...extra});
 const showLead=(id:string)=>{setDetail(id);setForm(null)};
 const button=(label:string,fn:()=>void,primary=false)=><button className={primary?'primary':''} disabled={busy} onClick={fn}>{tr(label)}</button>;
 async function startEnrollment(l:Lead){if(l.stage==='paper'||await act('crm.prepare',{leadId:l.id}))openForm('enroll',l)}
 function move(l:Lead,stage:Stage){
  if(!canEdit(l)||stage===l.stage)return;
  if(l.stage==='lost'){if(admin)openForm('reopen',l);return}
  if(!activeStage(l.stage))return;
  if(stage==='won'){if(write('crmEnroll'))void startEnrollment(l);return}
  if(stage==='booked'){openForm('book',l);return}
  // «Перезвонить» and «Не пришёл» are reached by what happened: a contact without an answer, a visit nobody came to
  if(stage==='recall'){if(l.stage==='fresh')openForm('activity',l);return}
  if(stage==='noshow'){const v=allVisits.find(v=>v.leadId===l.id&&v.status==='planned'&&v.date<=day);if(v)openForm('result',l,{visitId:v.id,result:'missed'});return}
  if(stage==='visited'){const v=allVisits.find(v=>v.leadId===l.id&&v.status==='planned');if(v)openForm('result',l,{visitId:v.id,result:'came'});else openForm('book',l);return}
  if(stage==='contact'&&!l.firstContact){openForm('activity',l);return}
  if(stage!=='fresh')openForm('stage',l,{stage});
 }
 function visitRow(v:Visit){
  const l=c.leads.find(l=>l.id===v.leadId);if(!l)return null;
  const manage=canEdit(l),mark=manage||write('crmVisits')&&v.host===me&&viewer.groupIds?.includes(v.groupId);
  return <article key={v.id} className="crm-visit"><time>{v.time}<small>{v.date}</small></time><div><strong>{sales||analysis?<button className="textbtn" onClick={()=>showLead(l.id)}>{l.name||l.parent}</button>:l.name}</strong>
   <p>{tr(visitKinds[v.kind])}{v.kind==='trial'?' · 0 '+tr('сум'):''} · {gn(v.groupId)}</p><small>{name(v.host)}{l.phone?' · '+l.phone:''}{v.note?' · '+v.note:''}</small></div><span className={'crm-pill '+v.status}>{tr(resultNames[v.status])}</span>
   <div className="crm-row-actions">{mark&&!['moved','cancelled'].includes(v.status)&&button(v.status==='planned'?'Отметить результат':'Исправить результат',()=>openForm('result',l,{visitId:v.id,result:v.status==='planned'?'came':v.status}))}{manage&&v.status==='planned'&&button('Перенести',()=>openForm('book',l,{visitId:v.id}))}</div></article>;
 }
 const weekStart=shiftDay(date,-((new Date(date+'T12:00Z').getUTCDay()+6)%7)),week=Array.from({length:7},(_,i)=>shiftDay(weekStart,i));
 const late=allTasks.filter(t=>t.due<now).length,active=owned.filter(l=>activeStage(l.stage)),month=day.slice(0,7);
 const menu=([['desk','Рабочий стол',Gauge,'green',sales],['board','Сделки',Columns3,'red',sales],['tasks','Задачи',ClipboardList,'violet',sales,late],['contacts','Контакты',BookUser,'teal',sales],['calendar','Календарь визитов',CalendarDays,'blue',calendar],
  ['report','Отчёт',ChartNoAxesColumn,'red',analysis],['trials','Пробные дни',Sprout,'green',analysis],['rnp','RNP',Target,'violet',analysis],['staff','Сотрудники',Users,'amber',admin],['events','События',History,'blue',sales],['calls','Звонки',Phone,'green',Boolean(toCalls)]] as [string,string,LucideIcon,string,boolean,number?][]).filter(m=>m[4]).map(([id,label,icon,tone,,badge])=>({id,label,icon,tone,badge}));
 const selected=menu.some(m=>m.id===tab)?tab:menu[0]?.id,pick=(id:string)=>id==='calls'?toCalls?.():tabSet(id as Tab);
 const x:Ctx={s,c,now,me,admin,owned,tasks:allTasks,visits:allVisits,people,busy,name,gn,stamp,open:showLead,canEdit};
 const wonOn=(d:string)=>owned.filter(l=>l.stage==='won'&&l.enrolledAt?.startsWith(d)).length,wonMonth=owned.filter(l=>l.stage==='won'&&l.enrolledAt?.startsWith(month));
 const pickList=(value:string,setter:(v:string)=>void,label:string,opts:string[][])=><select aria-label={tr(label)} value={value} onChange={e=>setter(e.target.value)}><option value="">{tr(label)}: {tr('все')}</option>{opts.map(([id,n])=><option key={id} value={id}>{n}</option>)}</select>;
 return <div className="crm-page crm-shell"><CrmMenu items={menu} value={selected??''} pick={pick}/><div className="crm-main">
 {selected==='desk'&&<Desk x={x} icon={Gauge} go={to=>to==='calls'?(toCalls?toCalls():tabSet('events')):tabSet(to as Tab)}/>}
 {selected==='board'&&<section className="crm-board-panel fb-panel"><Head icon={Columns3} title="Сделки" note={tr('заявки родителей: от первого обращения до зачисления')}>
   {admin&&<Seg value={mine?'mine':'all'} set={v=>setMine(v==='mine')} items={[['all','Все'],['mine','Мои']]}/>}<Seg value={mode} set={setMode} items={[['board','Канбан'],['list','Список']]}/>
   <div className="crm-search"><Search size={17}/><input aria-label={tr('Поиск заявки')} placeholder={tr('Ребёнок, родитель или телефон')} value={q} onChange={e=>setQ(e.target.value)}/></div>
   {admin&&pickList(owner,setOwner,'Ответственный',people.filter(p=>p.sales).map(p=>[p.id,tr(p.name)]))}{pickList(source,setSource,'Источник',sources.map(v=>[v,tr(v)]))}{pickList(group,setGroup,'Группа',s.groups.map(g=>[g.id,g.name]))}
   {admin&&<button aria-label={tr('График и сроки')} title={tr('График и сроки')} onClick={()=>openForm('settings')}><Settings2 size={17}/></button>}
   {write('crm')&&<button className="primary" onClick={()=>openForm('create')}><Plus size={18}/>{tr('Создать сделку')}</button>}</Head>
  <div className="fb-stats"><div><small>{tr('Всего на воронке')}</small><strong>{active.length}</strong></div>
   <button className="amber" aria-pressed={noTask} onClick={()=>setNoTask(!noTask)}><small>{tr('Без задач')}</small><strong>{active.filter(l=>!allTasks.some(t=>t.leadId===l.id)).length}</strong></button>
   <button className="red" aria-pressed={overdue} onClick={()=>setOverdue(!overdue)}><small>{tr('Просроченные задачи')}</small><strong>{late}</strong></button>
   <div><small>{tr('Успех сегодня / вчера')}</small><strong>{wonOn(day)} / {wonOn(shiftDay(day,-1))}</strong></div>
   <div className="right"><small>{tr('Показано')}</small><strong>{visible.length} {tr('сделок')}</strong></div></div>
  <div className="fb-won"><span><Check size={14}/>{tr('Зачислено за')} {new Intl.DateTimeFormat(locale,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'))}:</span>{people.filter(p=>wonMonth.some(l=>l.owner===p.id)).map(p=><i key={p.id}>{tr(p.name)} <b>{wonMonth.filter(l=>l.owner===p.id).length}</b></i>)}<i className="total">{tr('Всего')} <b>{wonMonth.length}</b></i></div>
  {!owned.length&&<div className="crm-empty"><Inbox size={29}/><div><h3>{tr('Пока нет заявок')}</h3><p>{tr('Добавьте обращение родителя, чтобы назначить первый звонок или визит.')}</p></div></div>}
  {mode==='board'?<DealBoard x={x} leads={visible} shown={stages} facts={facts} move={move} create={write('crm')?()=>openForm('create'):undefined}/>
  :<div className="tablewrap fb-table"><table><thead><tr>{['Ребёнок / родитель','Телефон','Этап','Источник','Ответственный','Следующее действие'].map(h=><th key={h}>{tr(h)}</th>)}</tr></thead><tbody>{visible.map(l=>{const t=nextTask(c,l.id);return <tr key={l.id}><td data-label={tr('Ребёнок / родитель')}><button className="textbtn" onClick={()=>showLead(l.id)}>{l.name||l.parent||l.phone}</button></td><td data-label={tr('Телефон')}>{l.phone}</td><td data-label={tr('Этап')}><span className={'crm-stage-label st-'+l.stage}>{tr(stageNames[l.stage])}</span></td><td data-label={tr('Источник')}>{tr(l.source)}</td><td data-label={tr('Ответственный')}>{name(l.owner)}</td><td data-label={tr('Следующее действие')}>{t?callText(tr,t.label)+' · '+stamp(t.due):'—'}</td></tr>})}</tbody></table>{!visible.length&&!!owned.length&&<p className="crm-empty">{tr('По выбранным условиям заявок нет')}</p>}</div>}
  {mode==='board'&&<p className="fb-tip">{tr('Перетащите карточку в другую колонку, чтобы изменить этап. Щелчок по карточке — открыть сделку.')}</p>}</section>}
 {selected==='tasks'&&<TaskBoard x={x} done={(l,t)=>openForm('task',l,{taskId:t.id})}/>}
 {selected==='contacts'&&<Contacts x={x}/>}
 {selected==='staff'&&<Staff x={x} icon={Users}/>}
 {selected==='events'&&<Events x={x} icon={History}/>}
 {selected==='calendar'&&<section className="crm-surface"><div className="crm-section-head"><h2>{tr('Календарь визитов')}</h2><div className="crm-inline"><button aria-label={tr('Предыдущая неделя')} onClick={()=>setDate(shiftDay(date,-7))}><ChevronLeft size={16}/></button><input aria-label={tr('Дата визита')} type="date" value={date} onChange={e=>{if(e.target.value)setDate(e.target.value)}}/><button aria-label={tr('Следующая неделя')} onClick={()=>setDate(shiftDay(date,7))}><ChevronRight size={16}/></button><button onClick={()=>setDate(day)}>{tr('Сегодня')}</button></div></div>
 <div className="crm-week-strip">{week.map(d=><button key={d} aria-pressed={d===date} onClick={()=>setDate(d)}><small>{tr(['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][new Date(d+'T12:00Z').getUTCDay()])}</small><strong>{Number(d.slice(-2))}</strong><span>{allVisits.filter(v=>v.date===d&&!['moved','cancelled'].includes(v.status)).length}</span></button>)}</div>
 {allVisits.filter(v=>v.date===date).sort((a,b)=>a.time.localeCompare(b.time)).map(visitRow)}{!allVisits.some(v=>v.date===date)&&<div className="crm-empty"><CalendarDays size={26}/>{tr('На этот день визитов нет')}</div>}</section>}
 {selected==='trials'&&<TrialStats s={s} openLead={showLead}/>}
 {selected==='rnp'&&<Rnp s={s} act={act} canPlan={write('crmReports')}/>}
 {selected==='report'&&<SalesReport s={s} finance={read('finance')} openLead={showLead}/>}
 {lead&&!form&&!call&&<SalesDialog title={lead.name||lead.parent||tr('Заявка')} onClose={()=>setDetail('')} wide><div className="crm-detail"><div className="crm-detail-top"><span className={'crm-stage-label st-'+lead.stage}>{tr(stageNames[lead.stage])}</span><span>{tr(lead.source)}</span>{lead.stage==='won'&&<strong>{tr(paidDate(s,lead.id)?'Первая оплата получена':'Ожидается первая оплата')}</strong>}</div>
 <dl>{[['Родитель',lead.parent],['Телефон',lead.phone],['Контакт в мессенджере',lead.messenger],['Ответственный',name(lead.owner)],['Группа',gn(lead.groupId)],['Возраст ребёнка',lead.age||lead.birth],['Желаемая дата начала',lead.desired],['Дата обращения',stamp(lead.created)],['Решение семьи',tr(lead.decision||'')],['Причина отказа',tr(lead.lostReason||'')]].filter(a=>a[1]).map(([key,value])=><div key={key}><dt>{tr(key)}</dt><dd>{key==='Телефон'?<a className="tb-phone" href={'tel:'+value}>{value}</a>:value}</dd></div>)}</dl>
 {canEdit(lead)&&activeStage(lead.stage)&&<div className="crm-detail-actions">{button('Записать контакт',()=>openForm('activity',lead),true)}{button('Записать на визит',()=>openForm('book',lead))}{button('Изменить этап',()=>openForm('stage',lead))}{button('Изменить заявку',()=>openForm('edit',lead))}{c.visits.some(v=>v.leadId===lead.id&&v.status==='came')&&button('Решение семьи',()=>openForm('decision',lead))}{admin&&button('Объединить дубли',()=>openForm('merge',lead))}</div>}
 {activeStage(lead.stage)&&write('crmEnroll')&&(admin||lead.owner===me)&&button(lead.stage==='paper'?'Зачислить ребёнка':'Начать оформление',()=>{void startEnrollment(lead)},true)}
 {lead.stage==='lost'&&admin&&button('Вернуть в работу',()=>openForm('reopen',lead))}
 {lead.stage==='won'&&read('finance')&&(()=>{const line=firstPayment(s,lead.id);return line&&<details className="crm-receipt"><summary>{tr('Открыть кассовую операцию')}</summary><dl>{[['Первая оплата',money(line.amount)+' '+tr('сум')],['Дата',line.date],['Тип оплаты',paymentMethodLabel(line.method||'',language)],['Номер операции',line.id],['Комментарий',line.note]].filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{tr(k)}</dt><dd>{v}</dd></div>)}</dl></details>})()}
 {nextTask(c,lead.id)&&<div className="crm-next"><Clock3 size={16}/><span>{callText(tr,nextTask(c,lead.id)!.label)} · {stamp(nextTask(c,lead.id)!.due)}</span>{canEdit(lead)&&button('Изменить',()=>openForm('task',lead))}</div>}
 {!!allVisits.filter(v=>v.leadId===lead.id).length&&<><h3>{tr('Визиты')}</h3>{allVisits.filter(v=>v.leadId===lead.id).sort((a,b)=>b.date.localeCompare(a.date)).map(visitRow)}</>}
 <h3>{tr('История заявки')}</h3><ol className="crm-history">{c.events.filter(e=>e.leadId===lead.id).map(e=><li key={e.id}><time>{stamp(e.at)}</time><div><b>{tr(e.label)}</b>{e.note&&<span>{e.note.split(' · ').map(x=>callText(tr,x)).join(' · ')}</span>}{e.callId&&e.label==='Звонок'&&e.note.startsWith('Связались')&&<button className="textbtn crm-call-link" onClick={()=>setCall(e.callId!)}>▶ {tr('Запись и разбор')}<ScoreMark score={e.score}/></button>}<small>{tr(e.actor)}</small></div></li>)}</ol></div></SalesDialog>}
 {call&&<CallCard id={call} s={s} viewer={viewer} onClose={()=>setCall('')}/>}
 {form&&<SalesForm key={JSON.stringify(form)} spec={form} viewer={viewer} s={s} act={act} busy={busy} close={()=>setForm(null)} openLead={showLead} waitlist={(id,groupId)=>setForm({kind:'stage',leadId:id,stage:'wait',groupId})}/>}</div></div>
}
