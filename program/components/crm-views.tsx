'use client';
// The CRM windows built after the clinic's CRM (FMS): the side menu, the deals board with its cards, the tasks by deadlines,
// the contacts, the events journal, the desk with the main figures and the staff table. All of them only read the state;
// every change goes through the forms of crm-forms.tsx.
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {CalendarDays,Check,ChevronLeft,ChevronRight,ClipboardList,Clock3,ExternalLink,Phone,Plus,Search,BellRing,UserRound,type LucideIcon} from 'lucide-react';
import {useInterface} from '../lib/language';
import type {State} from '../lib/model';
import {activeStage,normalizePhone,paidDate,shiftDay,stageNames,type Crm,type Entry,type Lead,type Person,type Stage,type Task,type Visit} from '../lib/crm-data';
import {callText} from '../lib/calls-text';

export type Ctx={s:State;c:Crm;now:string;me:string;admin:boolean;owned:Lead[];tasks:Task[];visits:Visit[];people:Person[];busy:boolean;
 name:(id:string)=>string;gn:(id:string)=>string;stamp:(v:string)=>string;open:(id:string)=>void;canEdit:(l:Lead)=>boolean};
export const stageHint:Record<Stage,string>={fresh:'Звонок / Instagram / сайт',recall:'Не ответили — звоним ещё',contact:'Ждём решения',booked:'Экскурсия или пробный день',noshow:'Позвонить и перенести визит',visited:'Ждём решения семьи',paper:'Договор и документы',won:'Ребёнок в группе',wait:'Нет места в группе',lost:'Причина указана'};
/** the parent's name; a telephone number written into the name field is not a name */
export const parentOf=(l:Lead)=>/^[+\d\s()-]{7,}$/.test(l.parent)?'':l.parent;
const initials=(t:string)=>t.trim().split(/\s+/).slice(0,2).map(w=>w[0]?.toUpperCase()??'').join('');
const dayNumber=(d:string)=>Date.parse(d.slice(0,10)+'T00:00:00Z')/86400000;
const talk=(e:Entry)=>e.label==='Связались'||e.label==='Звонок'&&e.note.startsWith('Связались');
const tried=(e:Entry)=>talk(e)||e.label==='Звонок'||e.label==='Пропущенный звонок';
export type Facts={last?:Entry;tries:number;talked:number;staged:string};
/** what the history says about every deal: the last line, the call attempts, when it came to its stage */
export function leadFacts(c:Crm){
 const m=new Map<string,Facts>(),staged=new Set<string>();
 for(const l of c.leads)m.set(l.id,{tries:0,talked:0,staged:l.created});
 // the events lie newest first: the first stage change met is the last one made
 for(const e of c.events){const f=m.get(e.leadId);if(!f)continue;f.last??=e;if(tried(e))f.tries++;if(talk(e))f.talked++;if(e.to&&!staged.has(e.leadId)){f.staged=e.at;staged.add(e.leadId)}}
 return m;
}
export function Head({icon:Icon,title,note,children}:{icon:LucideIcon;title:string;note?:ReactNode;children?:ReactNode}){
 const {tr}=useInterface();
 return <div className="fb-head"><span className="fb-ico"><Icon size={19}/></span><div className="fb-title"><h2>{tr(title)}</h2>{note&&<small>{note}</small>}</div>{children}</div>;
}
export function Seg<T extends string>({value,set,items}:{value:T;set:(v:T)=>void;items:readonly (readonly [T,string])[]}){
 const {tr}=useInterface();
 return <div className="crm-mode">{items.map(([id,label])=><button key={id} aria-pressed={value===id} onClick={()=>set(id)}>{tr(label)}</button>)}</div>;
}
export type MenuItem={id:string;label:string;icon:LucideIcon;tone:string;badge?:number};
export function CrmMenu({items,value,pick}:{items:MenuItem[];value:string;pick:(id:string)=>void}){
 const {tr}=useInterface();
 return <nav className="crm-nav" aria-label={tr('Разделы CRM')}>{items.map(i=><button key={i.id} className={'tone-'+i.tone} aria-current={value===i.id?'page':undefined} onClick={()=>pick(i.id)}><span className="crm-nav-ico"><i.icon size={17}/></span><span className="crm-nav-label">{tr(i.label)}</span>{!!i.badge&&<em>{i.badge}</em>}</button>)}</nav>;
}

function DealCard({x,l,f}:{x:Ctx;l:Lead;f:Facts}){
 const {tr}=useInterface(),t=x.tasks.find(t=>t.leadId===l.id),late=!!t&&t.due<x.now,par=parentOf(l),named=!!(l.name||par),title=l.name||par||l.phone||tr('Заявка'),days=Math.max(0,dayNumber(x.now)-dayNumber(f.staged));
 return <button className={'fb-card st-'+l.stage} draggable={x.canEdit(l)&&activeStage(l.stage)} onDragStart={e=>e.dataTransfer.setData('text/plain',l.id)} onClick={()=>x.open(l.id)}>
  <span className="fb-top"><span className="fb-ava">{named?initials(title):<Phone size={16}/>}</span><span className="fb-who"><strong title={title}>{title}</strong><small>{l.name&&par?par:''}{l.name&&par&&l.phone?' · ':''}{named?l.phone:tr(l.source)}</small></span><em className="fb-days">{days} {tr('дн')}</em></span>
  <span className="fb-tags"><i className="src">{tr(l.source)}</i>{l.groupId&&<i>{x.gn(l.groupId)}</i>}{(l.age||l.birth)&&<i>{l.age||l.birth}</i>}</span>
  {f.last&&<span className="fb-note">{tr(f.last.label)}{f.last.note?': '+f.last.note.split(' · ').map(p=>callText(tr,p)).join(' · '):''}</span>}
  <span className={'fb-chip'+(f.tries&&!f.talked?' warn':'')}><Phone size={12}/>{tr('попыток')} {f.tries} · <b>{tr('связались')} {f.talked}</b></span>
  {l.stage==='won'&&<span className="fb-chip ok"><Check size={12}/>{tr(paidDate(x.s,l.id)?'Первая оплата получена':'Ожидается первая оплата')}</span>}
  <span className="fb-open"><Clock3 size={12}/>{tr('открыта')} {x.stamp(l.created)}</span>
  <span className="fb-foot">{t?<i className={late?'late':'due'} title={callText(tr,t.label)}>{late?tr('просрочено'):x.stamp(t.due)}</i>:activeStage(l.stage)?<i className="none">{tr('нет задач')}</i>:<i/>}<b><UserRound size={12}/>{x.name(l.owner)}</b></span>
 </button>;
}
/** The deals board: a column a stage, as the clinic's «Амбулатория» board */
/** A board of columns in one row that moves sideways, as the clinic's boards do: arrows at the edges (a press — one column,
 *  held — on and on), pulling the free space, Shift + wheel; the wheel over a column scrolls its cards; a carried card
 *  near an edge moves the board under it. The page itself never scrolls sideways — only this box. */
export function BoardScroll({className,label,children}:{className:string;label?:string;children:ReactNode}){
 const {tr}=useInterface(),ref=useRef<HTMLDivElement>(null),[edge,setEdge]=useState({left:false,right:false});
 const update=useCallback(()=>{const el=ref.current;if(el)setEdge({left:el.scrollLeft>2,right:el.scrollLeft+el.clientWidth<el.scrollWidth-2})},[]);
 useEffect(()=>{const el=ref.current;if(!el)return;update();
  const ro=typeof ResizeObserver==='undefined'?null:new ResizeObserver(update);if(ro){ro.observe(el);for(const c of Array.from(el.children))ro.observe(c)}
  el.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update);
  const scrolls=(n:HTMLElement)=>{const oy=getComputedStyle(n).overflowY;return (oy==='auto'||oy==='scroll')&&n.scrollHeight>n.clientHeight+1};
  const wheel=(e:WheelEvent)=>{if(e.ctrlKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
   const t=e.target as HTMLElement,col=Array.from(el.children).find(c=>c.contains(t));
   if(col&&!e.shiftKey){for(let n:HTMLElement|null=t;n&&n!==col;n=n.parentElement)if(scrolls(n))return;
    const list=Array.from(col.querySelectorAll<HTMLElement>('*')).find(scrolls);if(list){e.preventDefault();list.scrollTop+=e.deltaY}return}
   if(!e.shiftKey||el.scrollWidth<=el.clientWidth)return;e.preventDefault();el.scrollLeft+=e.deltaY};
  el.addEventListener('wheel',wheel,{passive:false});
  return ()=>{ro?.disconnect();el.removeEventListener('scroll',update);el.removeEventListener('wheel',wheel);window.removeEventListener('resize',update)}},[update]);
 const go=(dir:number)=>{const el=ref.current;if(!el)return;const first=el.children[0] as HTMLElement|undefined;el.scrollBy({left:dir*Math.max((first?.offsetWidth??260)+10,el.clientWidth/3),behavior:'smooth'})};
 const hold=useRef<number|null>(null),stop=()=>{if(hold.current!==null)window.clearInterval(hold.current);hold.current=null};
 const press=(dir:number)=>{go(dir);stop();let ticks=0;hold.current=window.setInterval(()=>{if(++ticks>20)ref.current?.scrollBy({left:dir*28})},16)};
 useEffect(()=>stop,[]);
 const down=(e:React.MouseEvent)=>{const el=ref.current;if(!el||e.button!==0||(e.target as HTMLElement).closest('[draggable="true"],button,a,input,select,textarea,label'))return;
  const from={x:e.clientX,left:el.scrollLeft};let moved=false;
  const move=(ev:MouseEvent)=>{const dx=ev.clientX-from.x;if(Math.abs(dx)>3)moved=true;if(moved){el.scrollLeft=from.left-dx;ev.preventDefault()}};
  const up=()=>{document.body.style.cursor='';window.removeEventListener('mousemove',move);window.removeEventListener('mouseup',up)};
  document.body.style.cursor='grabbing';window.addEventListener('mousemove',move);window.addEventListener('mouseup',up)};
 const over=(e:React.DragEvent)=>{const el=ref.current;if(!el)return;const r=el.getBoundingClientRect(),zone=90;
  if(e.clientX<r.left+zone)el.scrollLeft-=Math.ceil((r.left+zone-e.clientX)/zone*24);else if(e.clientX>r.right-zone)el.scrollLeft+=Math.ceil((e.clientX-(r.right-zone))/zone*24)};
 const arrow=(dir:number,show:boolean)=>show&&<button type="button" className={'bs-arrow '+(dir<0?'left':'right')} aria-label={tr(dir<0?'Прокрутить влево':'Прокрутить вправо')} title={tr(dir<0?'Влево (зажмите — дальше)':'Вправо (зажмите — дальше)')}
  onMouseDown={e=>{e.preventDefault();press(dir)}} onMouseUp={stop} onMouseLeave={stop} onTouchStart={()=>press(dir)} onTouchEnd={stop} onKeyDown={e=>{if(e.key==='Enter'||e.key===' ')go(dir)}}>{dir<0?<ChevronLeft size={22}/>:<ChevronRight size={22}/>}</button>;
 return <div className="bs-wrap">{arrow(-1,edge.left)}<div ref={ref} className={'bs-scroll '+className} aria-label={label} onMouseDown={down} onDragOver={over}>{children}</div>{arrow(1,edge.right)}</div>;
}

export function DealBoard({x,leads,shown,facts,move,create}:{x:Ctx;leads:Lead[];shown:Stage[];facts:Map<string,Facts>;move:(l:Lead,st:Stage)=>void;create?:()=>void}){
 const {tr}=useInterface();
 return <BoardScroll className="fb-board" label={tr('Этапы заявок')}>{shown.map(st=>{
  const list=leads.filter(l=>l.stage===st),bare=activeStage(st)?list.filter(l=>!x.tasks.some(t=>t.leadId===l.id)).length:0;
  return <section key={st} className={'crm-column fb-col st-'+st} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const l=x.owned.find(l=>l.id===e.dataTransfer.getData('text/plain'));if(l)move(l,st)}}>
   <header><i/><h3>{tr(stageNames[st])}</h3><small>{list.length}</small></header><p className="fb-hint">{tr(stageHint[st])}</p>
   {!!bare&&<p className="fb-bare"><BellRing size={13}/>{tr('без задачи')}<b>{bare}</b></p>}
   {st==='fresh'&&create&&<button className="fb-add" onClick={create}><Plus size={14}/>{tr('Сделка')}</button>}
   <div className="fb-cards">{list.map(l=><DealCard key={l.id} x={x} l={l} f={facts.get(l.id)!}/>)}{!list.length&&<p className="crm-col-empty">{tr('Пусто')}</p>}</div>
  </section>})}</BoardScroll>;
}

const taskKind=(label:string):[string,LucideIcon,string]=>/^(Перезвонить|Связаться|Позвонить)/.test(label)?['Связаться',Phone,'green']:/визит/i.test(label)?['Визит',CalendarDays,'blue']:['Задача',ClipboardList,'violet'];
/** «Задачи»: the open tasks in columns by their deadline */
export function TaskBoard({x,done}:{x:Ctx;done:(l:Lead,t:Task)=>void}){
 const {tr}=useInterface(),[mode,setMode]=useState<'cols'|'list'>('cols'),[q,setQ]=useState(''),[who,setWho]=useState<'all'|'mine'>('all');
 const day=x.now.slice(0,10),tomorrow=shiftDay(day,1),weekEnd=shiftDay(day,(7-new Date(day+'T12:00Z').getUTCDay())%7);
 const lead=(t:Task)=>x.c.leads.find(l=>l.id===t.leadId)!,words=q.trim().toLowerCase(),digits=q.replace(/\D/g,'');
 const list=x.tasks.filter(t=>{const l=lead(t);return (who==='all'||t.owner===x.me)&&(!words||(l.name+' '+l.parent+' '+l.phone+' '+t.label).toLowerCase().includes(words)||digits.length>=3&&normalizePhone(l.phone).includes(digits))});
 const cols=([['late','Просроченные',(t:Task)=>t.due<x.now],['today','Сегодня',(t:Task)=>t.due>=x.now&&t.due.startsWith(day)],['tomorrow','Завтра',(t:Task)=>t.due.startsWith(tomorrow)],
  ['week','На этой неделе',(t:Task)=>t.due.slice(0,10)>tomorrow&&t.due.slice(0,10)<=weekEnd],['later','Позже',(t:Task)=>t.due.slice(0,10)>tomorrow&&t.due.slice(0,10)>weekEnd]] as const);
 const card=(t:Task)=>{const l=lead(t),late=t.due<x.now,[kind,Icon,tone]=taskKind(t.label);
  // the whole card opens the deal with its history (user 25.12: «vazifalarda lid karta bosilganda … ko'rish kerak»)
  return <article key={t.id} className={'tb-card click'+(late?' late':'')} title={tr('Открыть сделку')} onClick={e=>{if(!(e.target as HTMLElement).closest('button,a'))x.open(l.id)}}>{late&&<p className="tb-late"><BellRing size={13}/>{tr('Просрочена')}</p>}
   <div className="tb-row"><span className={'tb-kind '+tone}><Icon size={12}/>{tr(kind)}</span><time><Clock3 size={12}/>{x.stamp(t.due)}</time></div>
   <div className="tb-row"><strong>{l.name||l.parent||l.phone}</strong><button className="tb-open" aria-label={tr('Открыть сделку')} title={tr('Открыть сделку')} onClick={()=>x.open(l.id)}><ExternalLink size={14}/></button></div>
   {l.phone&&<a className="tb-phone" href={'tel:'+l.phone}>{l.phone}<span><Phone size={12}/></span></a>}
   <p className="tb-note">{callText(tr,t.label)}</p>
   <div className="tb-row"><small>{x.name(t.owner)}</small>{x.canEdit(l)&&<button className="tb-done" disabled={x.busy} onClick={()=>done(l,t)}><Check size={14}/>{tr('Выполнено')}</button>}</div></article>};
 return <section className="crm-surface fb-panel"><Head icon={ClipboardList} title="Задачи" note={tr('открытых задач')+': '+x.tasks.length}>
   <span className="fb-pill red"><BellRing size={13}/>{tr('Просроченные')}: {list.filter(cols[0][2]).length}</span><span className="fb-pill amber">{tr('Сегодня')}: {list.filter(cols[1][2]).length}</span>
   <div className="crm-search"><Search size={16}/><input aria-label={tr('Поиск задачи')} placeholder={tr('Ф.И.О., телефон или задача')} value={q} onChange={e=>setQ(e.target.value)}/></div>
   <Seg value={who} set={setWho} items={[['all','Все'],['mine','Мои']]}/><Seg value={mode} set={setMode} items={[['cols','По срокам'],['list','Список']]}/></Head>
  {mode==='cols'?<BoardScroll className="tb-board">{cols.map(([id,label,test])=>{const mine=list.filter(test);return <section key={id} className={'tb-col '+id}><header><h3>{tr(label)}</h3><small>{mine.length}</small></header><div className="fb-cards">{mine.map(card)}{!mine.length&&<p className="crm-col-empty"><Check size={18}/><br/>{tr('нет задач')}</p>}</div></section>})}</BoardScroll>
  :<div className="tablewrap fb-table"><table><thead><tr>{['Срок','Задача','Сделка','Телефон','Ответственный',''].map(h=><th key={h}>{tr(h)}</th>)}</tr></thead><tbody>{list.map(t=>{const l=lead(t);return <tr key={t.id}><td data-label={tr('Срок')} className={t.due<x.now?'crm-late':''}>{x.stamp(t.due)}</td><td data-label={tr('Задача')}>{callText(tr,t.label)}</td><td data-label={tr('Сделка')}><button className="textbtn" onClick={()=>x.open(l.id)}>{l.name||l.parent||l.phone}</button></td><td data-label={tr('Телефон')}>{l.phone}</td><td data-label={tr('Ответственный')}>{x.name(t.owner)}</td><td>{x.canEdit(l)&&<button disabled={x.busy} onClick={()=>done(l,t)}>{tr('Выполнено')}</button>}</td></tr>})}</tbody></table>{!list.length&&<p className="crm-empty">{tr('Задач по этому фильтру нет')}</p>}</div>}</section>;
}

/** «Контакты»: one line a family (a telephone number), with its deals */
export function Contacts({x}:{x:Ctx}){
 const {tr}=useInterface(),[q,setQ]=useState('');
 const rows=useMemo(()=>{const m=new Map<string,Lead[]>();for(const l of x.owned){const k=normalizePhone(l.phone)||l.messenger.trim().toLowerCase()||l.id;m.set(k,[...(m.get(k)??[]),l])}
  return [...m.values()].map(list=>list.sort((a,b)=>b.changed.localeCompare(a.changed))).sort((a,b)=>b[0].changed.localeCompare(a[0].changed))},[x.owned]);
 const words=q.trim().toLowerCase(),digits=q.replace(/\D/g,''),found=rows.filter(list=>!words||list.some(l=>(l.name+' '+l.parent+' '+l.phone+' '+l.messenger).toLowerCase().includes(words)||digits.length>=3&&normalizePhone(l.phone).includes(digits)));
 return <section className="crm-surface fb-panel"><Head icon={UserRound} title="Контакты" note={<>{tr('всего семей')} <b>{rows.length}</b> · {tr('последние обращения сверху')}</>}><div className="crm-search wide"><Search size={16}/><input aria-label={tr('Поиск контакта')} placeholder={tr('Ф.И.О. или телефон')} value={q} onChange={e=>setQ(e.target.value)}/></div></Head>
  <div className="tablewrap fb-table"><table><thead><tr>{['Родитель','Телефон','Ребёнок','Возраст','Этап','Последнее обращение','Сделки'].map(h=><th key={h}>{tr(h)}</th>)}</tr></thead>
   <tbody>{found.slice(0,400).map(list=>{const l=list[0];return <tr key={l.id}><td data-label={tr('Родитель')}><b>{parentOf(l)||'—'}</b></td><td data-label={tr('Телефон')}>{l.phone?<a className="tb-phone" href={'tel:'+l.phone}>{l.phone}<span><Phone size={12}/></span></a>:l.messenger||'—'}</td>
    <td data-label={tr('Ребёнок')}>{[...new Set(list.map(a=>a.name).filter(Boolean))].join(', ')||'—'}</td><td data-label={tr('Возраст')}>{l.age||l.birth||'—'}</td><td data-label={tr('Этап')}><span className={'crm-stage-label st-'+l.stage}>{tr(stageNames[l.stage])}</span></td>
    <td data-label={tr('Последнее обращение')}>{x.stamp(l.changed)}</td><td data-label={tr('Сделки')}><button className="textbtn" onClick={()=>x.open(l.id)}>{list.length} — {tr('открыть')}</button></td></tr>})}</tbody></table>
   {!found.length&&<p className="crm-empty">{tr('Ничего не найдено')}</p>}{found.length>400&&<p className="call-muted">{tr('Показаны первые 400 — уточните поиск')}</p>}</div></section>;
}

const eventKind=(e:Entry)=>e.label==='Новая заявка'?'new':e.to?'stage':e.label==='Карточка изменена'||e.label==='Объединение дублей'?'edit':e.label.startsWith('Задача')?'task':e.callId||e.label==='Звонок'||e.label==='Пропущенный звонок'?'call':'note';
const kindNames={new:'Новая сделка',stage:'Смена этапа',edit:'Изменение',note:'Примечание',task:'Задача',call:'Звонок'} as const;
const kindTabs=[['','Все'],['new','Новые сделки'],['stage','Этапы'],['edit','Изменения'],['note','Примечания'],['task','Задачи'],['call','Звонки']] as const;
/** «События»: everything that happened to the deals, newest first */
export function Events({x,icon}:{x:Ctx;icon:LucideIcon}){
 const {tr}=useInterface(),day=x.now.slice(0,10),[from,setFrom]=useState(shiftDay(day,-7)),[to,setTo]=useState(day),[kind,setKind]=useState(''),[q,setQ]=useState('');
 const ids=useMemo(()=>new Map(x.owned.map(l=>[l.id,l])),[x.owned]);
 const period=x.c.events.filter(e=>ids.has(e.leadId)&&e.at.slice(0,10)>=from&&e.at.slice(0,10)<=to),words=q.trim().toLowerCase();
 const what=(e:Entry)=>{const note=e.note.split(' · ').map(p=>callText(tr,p)).join(' · ');return eventKind(e)==='stage'?'→ «'+tr(stageNames[e.to!])+'»'+(note?' · '+note:''):tr(e.label)+(note?' · '+note:'')};
 const title=(e:Entry)=>{const l=ids.get(e.leadId)!;return l.name||l.parent||l.phone};
 const list=period.filter(e=>(!kind||eventKind(e)===kind)&&(!words||(title(e)+' '+e.actor+' '+e.label+' '+e.note).toLowerCase().includes(words)));
 return <section className="crm-surface fb-panel"><Head icon={icon} title="События" note={<><b>{list.length}</b> {tr('из')} <b>{period.length}</b> {tr('событий')}</>}>
   <div className="crm-inline"><input type="date" aria-label={tr('С даты')} value={from} max={to} onChange={e=>e.target.value&&setFrom(e.target.value)}/><span>–</span><input type="date" aria-label={tr('По дату')} value={to} min={from} onChange={e=>e.target.value&&setTo(e.target.value)}/></div>
   <div className="crm-search"><Search size={16}/><input aria-label={tr('Поиск события')} placeholder={tr('Сделка, сотрудник или текст')} value={q} onChange={e=>setQ(e.target.value)}/></div></Head>
  <div className="fb-kinds">{kindTabs.map(([id,label])=><button key={id} aria-pressed={kind===id} onClick={()=>setKind(id)}>{tr(label)}{id&&<> · {period.filter(e=>eventKind(e)===id).length}</>}</button>)}</div>
  <div className="tablewrap fb-table"><table><thead><tr>{['Дата','Автор','Событие','Сделка','Что произошло'].map(h=><th key={h}>{tr(h)}</th>)}</tr></thead>
   <tbody>{list.slice(0,500).map(e=><tr key={e.id}><td data-label={tr('Дата')}>{x.stamp(e.at)}</td><td data-label={tr('Автор')}>{tr(e.actor)}</td><td data-label={tr('Событие')}><span className={'fb-kind k-'+eventKind(e)}>{tr(kindNames[eventKind(e)])}</span></td>
    <td data-label={tr('Сделка')}><button className="textbtn" onClick={()=>x.open(e.leadId)}>{title(e)}</button></td><td data-label={tr('Что произошло')}>{what(e)}</td></tr>)}</tbody></table>
   {!list.length&&<p className="crm-empty">{tr('За этот период событий нет')}</p>}{list.length>500&&<p className="call-muted">{tr('Показаны первые 500 — сузьте период')}</p>}</div></section>;
}

const periods=[['today','Сегодня'],['yesterday','Вчера'],['week','Неделя'],['month','Месяц']] as const;
/** «Рабочий стол»: the large figures of the sales work for a period; a figure opens the window behind it */
export function Desk({x,icon,go}:{x:Ctx;icon:LucideIcon;go:(to:string)=>void}){
 const {tr}=useInterface(),[period,setPeriod]=useState<typeof periods[number][0]>('today'),[user,setUser]=useState('');
 const day=x.now.slice(0,10),from=period==='today'?day:period==='yesterday'?shiftDay(day,-1):period==='week'?shiftDay(day,-6):day.slice(0,8)+'01',to=period==='yesterday'?shiftDay(day,-1):day;
 const inside=(at?:string)=>!!at&&at.slice(0,10)>=from&&at.slice(0,10)<=to,leads=x.owned.filter(l=>!user||l.owner===user),ids=new Set(leads.map(l=>l.id));
 const tasks=x.tasks.filter(t=>ids.has(t.leadId)&&(!user||t.owner===user)),events=x.c.events.filter(e=>ids.has(e.leadId)&&inside(e.at)),active=leads.filter(l=>activeStage(l.stage));
 const tiles:[string,number,string,string,string][]=[
  ['Задачи к выполнению',tasks.length,'всего открытых','violet','tasks'],['Просроченные задачи',tasks.filter(t=>t.due<x.now).length,'срок уже прошёл',tasks.some(t=>t.due<x.now)?'red':'violet','tasks'],
  ['Выполненные задачи',events.filter(e=>e.label==='Задача выполнена').length,'за период','green','events'],['Сделок без задач',active.filter(l=>!tasks.some(t=>t.leadId===l.id)).length,'активных, без следующего шага','amber','board'],
  ['Новые сделки',leads.filter(l=>inside(l.created)).length,'за период','blue','board'],['Успешные сделки',leads.filter(l=>l.stage==='won'&&inside(l.enrolledAt)).length,'зачислено за период','green','report'],
  ['Отказы',events.filter(e=>e.to==='lost').length,'за период','gray','report'],['В работе',active.length,'сделок на воронке','blue','board'],
  ['Входящие звонки',events.filter(e=>e.label==='Звонок'&&e.note.includes('Входящий звонок')).length,'за период','green','calls'],['Исходящие звонки',events.filter(e=>e.label==='Звонок'&&e.note.includes('Исходящий звонок')).length,'за период','violet','calls'],
  ['Пропущенные звонки',events.filter(e=>e.label==='Пропущенный звонок').length,'за период',events.some(e=>e.label==='Пропущенный звонок')?'red':'gray','calls'],
  ['Визиты',x.visits.filter(v=>ids.has(v.leadId)&&inside(v.date)&&!['moved','cancelled'].includes(v.status)).length,'экскурсии и пробные дни за период','blue','calendar']];
 return <section className="fb-panel"><Head icon={icon} title="Рабочий стол" note={tr('главные цифры отдела продаж')}><Seg value={period} set={setPeriod} items={periods}/>
   {x.admin&&<select aria-label={tr('Сотрудник')} value={user} onChange={e=>setUser(e.target.value)}><option value="">{tr('Все сотрудники')}</option>{x.people.filter(p=>p.sales).map(p=><option key={p.id} value={p.id}>{tr(p.name)}</option>)}</select>}</Head>
  <div className="desk-tiles">{tiles.map(([label,n,note,tone,to])=><button key={label} className={'desk-tile '+tone} onClick={()=>go(to)}><small>{tr(label)}</small><strong>{n}</strong><span>{tr(note)}</span></button>)}</div></section>;
}

/** «Сотрудники»: who works with the deals and how much lies on each */
export function Staff({x,icon}:{x:Ctx;icon:LucideIcon}){
 const {tr}=useInterface(),month=x.now.slice(0,7);
 return <section className="crm-surface fb-panel"><Head icon={icon} title="Сотрудники" note={tr('кто ведёт заявки и принимает визиты')}/>
  <div className="tablewrap fb-table"><table><thead><tr>{['Сотрудник','Роль в CRM','В работе','Задачи','Просрочено','Зачислено за месяц','Визиты сегодня'].map(h=><th key={h}>{tr(h)}</th>)}</tr></thead>
   <tbody>{x.people.map(p=>{const mine=x.owned.filter(l=>l.owner===p.id),tasks=x.tasks.filter(t=>t.owner===p.id);return <tr key={p.id}><td data-label={tr('Сотрудник')}><b>{tr(p.name)}</b></td><td data-label={tr('Роль в CRM')}>{[p.sales&&tr('ведёт заявки'),p.host&&tr('принимает визиты')].filter(Boolean).join(', ')}</td>
    <td data-label={tr('В работе')}>{mine.filter(l=>activeStage(l.stage)).length}</td><td data-label={tr('Задачи')}>{tasks.length}</td><td data-label={tr('Просрочено')} className={tasks.some(t=>t.due<x.now)?'crm-late':''}>{tasks.filter(t=>t.due<x.now).length}</td>
    <td data-label={tr('Зачислено за месяц')}>{mine.filter(l=>l.stage==='won'&&l.enrolledAt?.startsWith(month)).length}</td><td data-label={tr('Визиты сегодня')}>{x.visits.filter(v=>v.host===p.id&&v.date===x.now.slice(0,10)&&!['moved','cancelled'].includes(v.status)).length}</td></tr>})}</tbody></table></div></section>;
}
