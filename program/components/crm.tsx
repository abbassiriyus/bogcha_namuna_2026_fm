'use client';
import {useEffect,useState} from 'react';
import {CalendarDays,ChartNoAxesColumn,Check,ChevronLeft,ChevronRight,ClipboardList,Clock3,Columns3,Filter,Inbox,List,Plus,Search,Settings2,Users} from 'lucide-react';
import {useInterface} from '../lib/language';
import {paymentMethodLabel,type State} from '../lib/model';
import {mayRead,mayWrite,type Viewer} from '../lib/roles';
import {activeStage,blankCrm,directory,firstPayment,localNow,nextTask,normalizePhone,paidDate,resultNames,shiftDay,sources,staffKey,stageNames,stages,visitKinds,type Lead,type Stage,type Visit} from '../lib/crm-data';
import {SalesDialog,SalesForm,type SalesAction,type SalesFormSpec} from './crm-forms';
import {SalesReport} from './crm-report';
import {CallCard,ScoreMark} from './calls';
import {callText} from '../lib/calls-text';
type Tab='board'|'tasks'|'calendar'|'report';
type Props={s:State;viewer:Viewer;act:SalesAction;busy:boolean;/** a lead to show at once (opened from a call) */focus?:string};
const tabs=[['board','Заявки',Columns3],['tasks','Мои задачи',ClipboardList],['calendar','Календарь визитов',CalendarDays],['report','Аналитика',ChartNoAxesColumn]] as const;
export function SalesDesk({s,viewer,act,busy,focus}:Props){
 const {tr,locale,money,language}=useInterface(),c=s.crm??blankCrm(),admin=viewer.kind==='admin',read=(k:string)=>mayRead(viewer,k),write=(k:string)=>mayWrite(viewer,k);
 const sales=read('crm')||read('crmEnroll'),calendar=sales||read('crmVisits'),analysis=read('crmReports');
 const [tab,tabSet]=useState<Tab>(sales?'board':calendar?'calendar':'report'),[mode,setMode]=useState('board'),[form,setForm]=useState<SalesFormSpec|null>(null),[detail,setDetail]=useState(focus??''),[call,setCall]=useState('');
 const [q,setQ]=useState(''),[source,setSource]=useState(''),[group,setGroup]=useState(''),[owner,setOwner]=useState(''),[stageFilter,setStageFilter]=useState(''),[overdue,setOverdue]=useState(false),[filters,setFilters]=useState(false);
 const [now,setNow]=useState(localNow),day=now.slice(0,10),[date,setDate]=useState(day),[who,setWho]=useState('all');
 useEffect(()=>{const t=setInterval(()=>setNow(localNow()),30000);return()=>clearInterval(t)},[]);
 const permitted=tabs.filter(([id])=>id==='board'||id==='tasks'?sales:id==='calendar'?calendar:analysis);
 const selected=permitted.some(t=>t[0]===tab)?tab:permitted[0]?.[0],people=directory(s),me=staffKey(viewer);
 const name=(id:string)=>tr(people.find(p=>p.id===id)?.name??(id===me?viewer.name:'—')),gn=(id:string)=>s.groups.find(g=>g.id===id)?.name??'—';
 const stamp=(v:string)=>v&&language==='uz'?Number(v.slice(8,10))+' '+['yan','fev','mar','apr','may','iyn','iyl','avg','sen','okt','noy','dek'][Number(v.slice(5,7))-1]+', '+v.slice(11):v?new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'}).format(new Date(v+'Z')):'—';
 const owned=c.leads.filter(l=>!l.mergedInto&&(admin||sales&&l.owner===me));
 const ownIds=new Set(owned.map(l=>l.id)),allTasks=c.tasks.filter(t=>!t.done&&ownIds.has(t.leadId)).sort((a,b)=>a.due.localeCompare(b.due));
 const allVisits=c.visits.filter(v=>admin||ownIds.has(v.leadId)||read('crmVisits')&&v.host===me&&viewer.groupIds?.includes(v.groupId));
 const visible=owned.filter(l=>(!source||source===l.source)&&(!owner||owner===l.owner)&&(!group||group===l.groupId)&&(!stageFilter||(stageFilter==='active'?activeStage(l.stage):stageFilter===l.stage))&&(!overdue||allTasks.some(t=>t.leadId===l.id&&t.due<now))&&(!q||(l.name+' '+l.parent+' '+l.phone+' '+l.messenger).toLowerCase().includes(q.toLowerCase())||q.replace(/\D/g,'').length>=3&&normalizePhone(l.phone).includes(q.replace(/\D/g,'')))).sort((a,b)=>b.changed.localeCompare(a.changed));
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
  if(stage==='visited'){const v=allVisits.find(v=>v.leadId===l.id&&v.status==='planned');if(v)openForm('result',l,{visitId:v.id,result:'came'});else openForm('book',l);return}
  if(stage==='contact'&&!l.firstContact){openForm('activity',l);return}
  if(stage!=='fresh')openForm('stage',l,{stage});
 }
 function card(l:Lead){
  const t=nextTask(c,l.id);
  return <button className="crm-card" key={l.id} draggable={canEdit(l)&&activeStage(l.stage)} onDragStart={e=>e.dataTransfer.setData('text/plain',l.id)} onClick={()=>showLead(l.id)}>
   <strong>{l.name||l.parent}</strong>{l.name&&<span>{l.parent}</span>}<span className="crm-card-origin">{tr(l.source)}{l.groupId?' · '+gn(l.groupId):''}</span>
   {t&&<span className={'crm-deadline '+(t.due<now?'late':'')}><Clock3 size={13}/>{t.due<now?tr('Просрочено')+' · ':''}{stamp(t.due)}</span>}
   <small>{t?callText(tr,t.label)+' · ':''}{name(l.owner)}</small>{l.stage==='won'&&<small>{tr(paidDate(s,l.id)?'Первая оплата получена':'Ожидается первая оплата')}</small>}
  </button>;
 }
 function visitRow(v:Visit){
  const l=c.leads.find(l=>l.id===v.leadId);if(!l)return null;
  const manage=canEdit(l),mark=manage||write('crmVisits')&&v.host===me&&viewer.groupIds?.includes(v.groupId);
  return <article key={v.id} className="crm-visit"><time>{v.time}<small>{v.date}</small></time><div><strong>{sales||analysis?<button className="textbtn" onClick={()=>showLead(l.id)}>{l.name||l.parent}</button>:l.name}</strong>
   <p>{tr(visitKinds[v.kind])}{v.kind==='trial'?' · 0 '+tr('сум'):''} · {gn(v.groupId)}</p><small>{name(v.host)}{l.phone?' · '+l.phone:''}{v.note?' · '+v.note:''}</small></div><span className={'crm-pill '+v.status}>{tr(resultNames[v.status])}</span>
   <div className="crm-row-actions">{mark&&!['moved','cancelled'].includes(v.status)&&button(v.status==='planned'?'Отметить результат':'Исправить результат',()=>openForm('result',l,{visitId:v.id,result:v.status==='planned'?'came':v.status}))}{manage&&v.status==='planned'&&button('Перенести',()=>openForm('book',l,{visitId:v.id}))}</div></article>;
 }
 const weekStart=shiftDay(date,-((new Date(date+'T12:00Z').getUTCDay()+6)%7)),week=Array.from({length:7},(_,i)=>shiftDay(weekStart,i));
 const filterCount=[source,group,owner,stageFilter,overdue].filter(Boolean).length;
 return <div className="crm-page"><div className="pagehead crm-heading"><div><h1>{tr('Воронка продаж')}</h1><p>{tr('Обращения родителей, визиты и зачисление детей')}</p></div><div className="actions">{admin&&<button aria-label={tr('График и сроки')} title={tr('График и сроки')} onClick={()=>openForm('settings')}><Settings2 size={17}/><span className="crm-optional">{tr('График и сроки')}</span></button>}{write('crm')&&<button className="primary" onClick={()=>openForm('create')}><Plus size={18}/>{tr('Новая заявка')}</button>}</div></div>
 {sales&&<div className="crm-metrics">{([
 ['В работе',owned.filter(l=>activeStage(l.stage)).length,Users,'navy',()=>{tabSet('board');setStageFilter('active');setOverdue(false);setFilters(true)}],
 ['Визиты сегодня',allVisits.filter(v=>v.date===day&&!['moved','cancelled'].includes(v.status)).length,CalendarDays,'cyan',()=>{tabSet('calendar');setDate(day)}],
 ['Просрочено',allTasks.filter(t=>t.due<now).length,Clock3,'orange',()=>{tabSet('tasks');setWho('late')}],
 ['Зачислены',owned.filter(l=>l.stage==='won').length,Check,'green',()=>{tabSet('board');setStageFilter('won');setFilters(true)}]
 ] as const).map(([label,n,Icon,color,fn])=><button key={label} className={'crm-metric '+color} onClick={fn}><span className="crm-metric-icon"><Icon size={20}/></span><span><small>{tr(label)}</small><strong>{money(n)}</strong></span></button>)}</div>}
 <div className="crm-tabs" role="navigation" aria-label={tr('Разделы воронки')}>{permitted.map(([id,label,Icon])=><button aria-pressed={selected===id} key={id} onClick={()=>tabSet(id)}><Icon size={17}/>{tr(label)}</button>)}</div>
 {selected==='board'&&<section className="crm-board-panel"><div className="crm-section-head"><h2>{tr('Заявки')} <small>{visible.length}</small></h2><div className="crm-mode"><button aria-pressed={mode==='board'} onClick={()=>setMode('board')}><Columns3 size={15}/>{tr('Доска')}</button><button aria-pressed={mode==='list'} onClick={()=>setMode('list')}><List size={15}/>{tr('Список')}</button></div></div>
 <div className="crm-searchbar"><div className="crm-search"><Search size={17}/><input aria-label={tr('Поиск заявки')} placeholder={tr('Ребёнок, родитель или телефон')} value={q} onChange={e=>setQ(e.target.value)}/></div><button aria-expanded={filters} onClick={()=>setFilters(!filters)}><Filter size={15}/>{tr('Фильтры')}{filterCount?' · '+filterCount:''}</button></div>
 {filters&&<div className="crm-filters">{[[source,setSource,'Источник',sources.map(x=>[x,tr(x)])],[group,setGroup,'Группа',s.groups.map(g=>[g.id,g.name])],[owner,setOwner,'Ответственный',people.filter(p=>p.sales).map(p=>[p.id,tr(p.name)])],[stageFilter,setStageFilter,'Этап',[['active',tr('В работе')],...stages.map(x=>[x,tr(stageNames[x])])]]].map(([value,setter,label,opts]:any)=><label key={label}>{tr(label)}<select value={value} onChange={e=>setter(e.target.value)}><option value="">{tr('Все')}</option>{opts.map(([id,n]:string[])=><option key={id} value={id}>{n}</option>)}</select></label>)}<label className="crm-check"><input type="checkbox" checked={overdue} onChange={e=>setOverdue(e.target.checked)}/>{tr('Только просроченные')}</label><button className="textbtn" onClick={()=>{setQ('');setSource('');setGroup('');setOwner('');setStageFilter('');setOverdue(false)}}>{tr('Сбросить')}</button></div>}
 {!owned.length&&<div className="crm-empty"><Inbox size={29}/><div><h3>{tr('Пока нет заявок')}</h3><p>{tr('Добавьте обращение родителя, чтобы назначить первый звонок или визит.')}</p></div></div>}
 {mode==='board'?<div className="crm-board" tabIndex={0} aria-label={tr('Этапы заявок')}>{stages.filter(x=>!stageFilter||(stageFilter==='active'?activeStage(x):stageFilter===x)).map(x=>{const leads=visible.filter(l=>l.stage===x);return <section key={x} className={'crm-column st-'+x} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const l=owned.find(l=>l.id===e.dataTransfer.getData('text/plain'));if(l)move(l,x)}}><header><i/><h3>{tr(stageNames[x])}</h3><small>{leads.length}</small></header>{leads.map(card)}{!leads.length&&<p className="crm-col-empty">{tr('Нет заявок')}</p>}</section>})}</div>
 :<div className="tablewrap"><table><thead><tr>{['Ребёнок / родитель','Этап','Источник','Ответственный','Следующее действие'].map(x=><th key={x}>{tr(x)}</th>)}</tr></thead><tbody>{visible.map(l=>{const t=nextTask(c,l.id);return <tr key={l.id}><td><button className="textbtn" onClick={()=>showLead(l.id)}>{l.name||l.parent}</button></td><td>{tr(stageNames[l.stage])}</td><td>{tr(l.source)}</td><td>{name(l.owner)}</td><td>{t?tr(t.label)+' · '+stamp(t.due):'—'}</td></tr>})}</tbody></table>{!visible.length&&!!owned.length&&<p className="crm-empty">{tr('По выбранным условиям заявок нет')}</p>}</div>}</section>}
 {selected==='tasks'&&<section className="crm-surface"><div className="crm-section-head"><h2>{tr('Мои задачи')}</h2><select aria-label={tr('Фильтр задач')} value={who} onChange={e=>setWho(e.target.value)}>{[['all','Все задачи'],['mine','Назначены мне'],['today','На сегодня'],['late','Просрочено']].map(([v,label])=><option key={v} value={v}>{tr(label)}</option>)}</select></div>
 {(()=>{const list=allTasks.filter(t=>who==='all'||who==='mine'&&t.owner===me||who==='today'&&t.due.startsWith(day)||who==='late'&&t.due<now);
 return list.length?list.map(t=>{const l=c.leads.find(x=>x.id===t.leadId)!;return <article className="crm-task" key={t.id}><Clock3 size={17}/><div><strong>{callText(tr,t.label)}</strong><button className="textbtn" onClick={()=>showLead(l.id)}>{l.name||l.parent} · {name(t.owner)}</button></div><span className={t.due<now?'crm-late':''}>{t.due<now?tr('Просрочено')+' · ':''}{stamp(t.due)}</span>{canEdit(l)&&button('Выполнить',()=>openForm('task',l,{taskId:t.id}))}</article>}):<div className="crm-empty"><Check size={24}/>{tr('Задач по этому фильтру нет')}</div>})()}</section>}
 {selected==='calendar'&&<section className="crm-surface"><div className="crm-section-head"><h2>{tr('Календарь визитов')}</h2><div className="crm-inline"><button aria-label={tr('Предыдущая неделя')} onClick={()=>setDate(shiftDay(date,-7))}><ChevronLeft size={16}/></button><input aria-label={tr('Дата визита')} type="date" value={date} onChange={e=>{if(e.target.value)setDate(e.target.value)}}/><button aria-label={tr('Следующая неделя')} onClick={()=>setDate(shiftDay(date,7))}><ChevronRight size={16}/></button><button onClick={()=>setDate(day)}>{tr('Сегодня')}</button></div></div>
 <div className="crm-week-strip">{week.map(d=><button key={d} aria-pressed={d===date} onClick={()=>setDate(d)}><small>{tr(['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][new Date(d+'T12:00Z').getUTCDay()])}</small><strong>{Number(d.slice(-2))}</strong><span>{allVisits.filter(v=>v.date===d&&!['moved','cancelled'].includes(v.status)).length}</span></button>)}</div>
 {allVisits.filter(v=>v.date===date).sort((a,b)=>a.time.localeCompare(b.time)).map(visitRow)}{!allVisits.some(v=>v.date===date)&&<div className="crm-empty"><CalendarDays size={26}/>{tr('На этот день визитов нет')}</div>}</section>}
 {selected==='report'&&<SalesReport s={s} finance={read('finance')} openLead={showLead}/>}
 {lead&&!form&&!call&&<SalesDialog title={lead.name||lead.parent||tr('Заявка')} onClose={()=>setDetail('')} wide><div className="crm-detail"><div className="crm-detail-top"><span className={'crm-stage-label st-'+lead.stage}>{tr(stageNames[lead.stage])}</span><span>{tr(lead.source)}</span>{lead.stage==='won'&&<strong>{tr(paidDate(s,lead.id)?'Первая оплата получена':'Ожидается первая оплата')}</strong>}</div>
 <dl>{[['Родитель',lead.parent],['Телефон',lead.phone],['Контакт в мессенджере',lead.messenger],['Ответственный',name(lead.owner)],['Группа',gn(lead.groupId)],['Возраст ребёнка',lead.age||lead.birth],['Желаемая дата начала',lead.desired],['Дата обращения',stamp(lead.created)],['Решение семьи',tr(lead.decision||'')],['Причина отказа',tr(lead.lostReason||'')]].filter(a=>a[1]).map(([key,value])=><div key={key}><dt>{tr(key)}</dt><dd>{value}</dd></div>)}</dl>
 {canEdit(lead)&&activeStage(lead.stage)&&<div className="crm-detail-actions">{button('Записать контакт',()=>openForm('activity',lead),true)}{button('Записать на визит',()=>openForm('book',lead))}{button('Изменить этап',()=>openForm('stage',lead))}{button('Изменить заявку',()=>openForm('edit',lead))}{c.visits.some(v=>v.leadId===lead.id&&v.status==='came')&&button('Решение семьи',()=>openForm('decision',lead))}{admin&&button('Объединить дубли',()=>openForm('merge',lead))}</div>}
 {activeStage(lead.stage)&&write('crmEnroll')&&(admin||lead.owner===me)&&button(lead.stage==='paper'?'Зачислить ребёнка':'Начать оформление',()=>{void startEnrollment(lead)},true)}
 {lead.stage==='lost'&&admin&&button('Вернуть в работу',()=>openForm('reopen',lead))}
 {lead.stage==='won'&&read('finance')&&(()=>{const line=firstPayment(s,lead.id);return line&&<details className="crm-receipt"><summary>{tr('Открыть кассовую операцию')}</summary><dl>{[['Первая оплата',money(line.amount)+' '+tr('сум')],['Дата',line.date],['Тип оплаты',paymentMethodLabel(line.method||'',language)],['Номер операции',line.id],['Комментарий',line.note]].filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{tr(k)}</dt><dd>{v}</dd></div>)}</dl></details>})()}
 {nextTask(c,lead.id)&&<div className="crm-next"><Clock3 size={16}/><span>{callText(tr,nextTask(c,lead.id)!.label)} · {stamp(nextTask(c,lead.id)!.due)}</span>{canEdit(lead)&&button('Изменить',()=>openForm('task',lead))}</div>}
 {!!allVisits.filter(v=>v.leadId===lead.id).length&&<><h3>{tr('Визиты')}</h3>{allVisits.filter(v=>v.leadId===lead.id).sort((a,b)=>b.date.localeCompare(a.date)).map(visitRow)}</>}
 <h3>{tr('История заявки')}</h3><ol className="crm-history">{c.events.filter(e=>e.leadId===lead.id).map(e=><li key={e.id}><time>{stamp(e.at)}</time><div><b>{tr(e.label)}</b>{e.note&&<span>{e.note.split(' · ').map(x=>callText(tr,x)).join(' · ')}</span>}{e.callId&&e.label==='Звонок'&&e.note.startsWith('Связались')&&<button className="textbtn crm-call-link" onClick={()=>setCall(e.callId!)}>▶ {tr('Запись и разбор')}<ScoreMark score={e.score}/></button>}<small>{tr(e.actor)}</small></div></li>)}</ol></div></SalesDialog>}
 {call&&<CallCard id={call} s={s} viewer={viewer} onClose={()=>setCall('')}/>}
 {form&&<SalesForm key={JSON.stringify(form)} spec={form} viewer={viewer} s={s} act={act} busy={busy} close={()=>setForm(null)} openLead={showLead} waitlist={(id,groupId)=>setForm({kind:'stage',leadId:id,stage:'wait',groupId})}/>}</div>
}
