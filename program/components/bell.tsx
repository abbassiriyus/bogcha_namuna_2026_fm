'use client';
// The bell of the top bar: a small window under it with what waits for the viewer right now — overdue tasks, missed calls
// to call back, today's tasks and visits, deals without a next step, and (for the owner) debts and low stock —
// then the birthdays of the next days. A line opens the window behind it. Closes on a click outside and on Escape.
import {useEffect,useRef,useState} from 'react';
import {Bell,BellRing,Cake,CalendarDays,Check,ClipboardList,Package,PhoneMissed,Wallet,type LucideIcon} from 'lucide-react';
import {useInterface} from '../lib/language';
import type {State} from '../lib/model';
import {mayRead,type Viewer} from '../lib/roles';
import {activeStage,localNow,staffKey} from '../lib/crm-data';
import type {Birthday} from '../lib/birthdays';

type Props={s:State;viewer:Viewer;birthdays:Birthday[];debtors:number;lowStock:number;openCrm:(section:string)=>void;openDebts:()=>void;openStock:()=>void;openBirthday:(b:Birthday)=>void};
export function BellMenu({s,viewer,birthdays,debtors,lowStock,openCrm,openDebts,openStock,openBirthday}:Props){
 const {tr}=useInterface(),[open,setOpen]=useState(false),box=useRef<HTMLDivElement>(null),admin=viewer.kind==='admin';
 useEffect(()=>{
  if(!open)return;
  const out=(e:MouseEvent)=>{if(!box.current?.contains(e.target as Node))setOpen(false)},key=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)};
  document.addEventListener('mousedown',out);document.addEventListener('keydown',key);
  return()=>{document.removeEventListener('mousedown',out);document.removeEventListener('keydown',key)};
 },[open]);
 const sales=mayRead(viewer,'crm')||mayRead(viewer,'crmEnroll'),host=mayRead(viewer,'crmVisits'),now=localNow(),day=now.slice(0,10),me=staffKey(viewer),c=s.crm;
 const mine=new Set(sales?(c?.leads??[]).filter(l=>!l.mergedInto&&(admin||l.owner===me)).map(l=>l.id):[]);
 const tasks=(c?.tasks??[]).filter(t=>!t.done&&mine.has(t.leadId)),callback=(label:string)=>label.startsWith('Перезвонить: пропущенный звонок');
 const missed=tasks.filter(t=>callback(t.label)).length,late=tasks.filter(t=>t.due<now&&!callback(t.label)).length,today=tasks.filter(t=>t.due>=now&&t.due.startsWith(day)&&!callback(t.label)).length;
 const bare=(c?.leads??[]).filter(l=>mine.has(l.id)&&activeStage(l.stage)&&!tasks.some(t=>t.leadId===l.id)).length;
 const visits=sales||host?(c?.visits??[]).filter(v=>v.date===day&&v.status==='planned'&&(admin||mine.has(v.leadId)||v.host===me)).length:0;
 const rows=([
  [missed,'Пропущенные звонки','ждут обратного звонка',PhoneMissed,'red',()=>openCrm('tasks')],
  [late,'Просроченные задачи','срок уже прошёл',BellRing,'red',()=>openCrm('tasks')],
  [today,'Задачи на сегодня','ещё не выполнены',ClipboardList,'amber',()=>openCrm('tasks')],
  [visits,'Визиты сегодня','экскурсии и пробные дни',CalendarDays,'blue',()=>openCrm('calendar')],
  [bare,'Сделки без задач','нет следующего шага',ClipboardList,'amber',()=>openCrm('board')],
  [admin?debtors:0,'Дети с задолженностью','открыть должников',Wallet,'amber',openDebts],
  [admin?lowStock:0,'Запас ниже минимального','позиции на складах',Package,'amber',openStock],
 ] as [number,string,string,LucideIcon,string,()=>void][]).filter(r=>r[0]>0);
 const count=missed+late+today+birthdays.length,hot=missed+late>0||birthdays.some(b=>b.inDays===0);
 const when=(b:Birthday)=>b.inDays===0?tr('сегодня'):b.inDays===1?tr('завтра'):tr('через N дн.').replace('N',String(b.inDays));
 return <div className="bellbox" ref={box}><button className="iconbtn notification" aria-expanded={open} aria-haspopup="dialog" onClick={()=>setOpen(!open)} aria-label={tr('Уведомления')} title={tr('Уведомления')}><Bell size={19}/>{count>0?<b className={'bellcount'+(hot?' hot':'')}>{count>99?'99+':count}</b>:rows.length>0&&<i/>}</button>
  {open&&<div className="bellmenu" role="dialog" aria-label={tr('Уведомления')}>
   {rows.length>0&&<p className="bellhead">{tr('Требует внимания')}</p>}
   {rows.map(([n,label,note,Icon,tone,fn])=><button key={label} className={'bellrow '+tone} onClick={()=>{setOpen(false);fn()}}><span className="bellico"><Icon size={16}/></span><span className="belltext"><strong>{tr(label)}</strong><small>{tr(note)}</small></span><b>{n}</b></button>)}
   {birthdays.length>0&&<p className="bellhead"><Cake size={13}/>{tr('Дни рождения в ближайшие 3 дня')}</p>}
   {birthdays.map(b=><button key={b.kind+b.row.id} className={'bellrow cake'+(b.inDays===0?' today':'')} onClick={()=>{setOpen(false);openBirthday(b)}}><span className="bellico"><Cake size={16}/></span><span className="belltext"><strong>{b.row.name}</strong><small>{tr(b.kind==='child'?'Ребёнок':'Сотрудник')} · {when(b)} · {b.date.split('-').reverse().join('.')} · {b.age} {tr('лет')}</small></span></button>)}
   {!rows.length&&!birthdays.length&&<p className="bellempty"><Check size={22}/>{tr('Всё спокойно — ничего не ждёт ответа')}</p>}
  </div>}</div>;
}
