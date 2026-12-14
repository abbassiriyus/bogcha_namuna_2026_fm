// What a telephone call does in the sales funnel. The calls themselves (recordings, texts, grades) live in the calls
// service; the funnel keeps only a line in the lead's history, the first contact and the next task.
import type {State} from './model.ts';
import {activeStage,afterWorkdays,blankCrm,directory,localNow,normalizePhone,ownerKey,stageNames,validDay,validStamp,validTime,workDue,type Crm,type Entry,type Lead,type Stage} from './crm-data.ts';

export type CallFact={id:string;at:string;dir:'in'|'out';phone:string;talk:number;status:'answered'|'missed';who?:string};
export type CallReview={summary?:string;score?:number|null;parent?:string;child?:string;age?:string;visit?:{date:string;time:string}|null;followup?:{who:string;date:string;time:string;note:string}|null};
export type CallLink={lead?:string;child?:string;created?:boolean;reopened?:boolean};
const actor='Телефония';
const key9=(phone:unknown)=>String(phone??'').replace(/\D/g,'').slice(-9);
export const callLength=(sec:number)=>sec>=60?Math.floor(sec/60)+' мин'+(sec%60?' '+sec%60+' с':''):sec+' с';
const text=(v:unknown,max:number)=>typeof v==='string'?v.replace(/\s+/g,' ').replace(/ · /g,' — ').trim().slice(0,max):'';

function tools(s:State,c:Crm,id:string,now:string){
 const event=(l:Lead,label:string,note='',extra:Partial<Entry>={})=>{c.events.unshift({id:id+'/'+c.events.length,leadId:l.id,at:now,actor,label,note,...extra});l.changed=now;};
 const stage=(l:Lead,to:Stage,note='')=>{if(l.stage!==to){const from=l.stage;l.stage=to;event(l,stageNames[to],note,{from,to});}};
 // the next step set by the telephone replaces only what the telephone (or the new-lead rule) set itself: a task the
 // seller wrote by hand stays
 const open=(l:Lead)=>c.tasks.filter(t=>t.leadId===l.id&&!t.done&&!t.visitId);
 const free=(l:Lead)=>open(l).every(t=>t.auto||t.label==='Первый ответ родителю');
 const task=(l:Lead,label:string,due:string)=>{
  if(!free(l))return;
  for(const t of open(l))t.done=true;
  c.tasks.push({id:id+'/task/'+c.tasks.length,leadId:l.id,owner:l.owner,label,due,done:false,auto:true});
 };
 return {event,stage,task};
}
// the history is kept newest first, so a call told late (an uploaded recording) is written at the moment it is told
const moment=(c:Crm,at:string,now:string)=>validStamp(at)&&at<=now&&(!c.events[0]||at>=c.events[0].at)?at:now;

/** A finished call: the lead it belongs to gets a line (and a new number that called in gets a lead). */
export function applyCall(input:State,f:CallFact,now=localNow()):{state:State;link:CallLink}{
 const key=key9(f.phone);
 if(typeof f.id!=='string'||f.id.length<6||f.id.length>120||key.length<9)return {state:input,link:{}};
 const before=input.crm?.events.find(e=>e.callId===f.id);
 if(before)return {state:input,link:{lead:before.leadId}};
 if(input.audit.some(a=>a.id==='call:'+f.id))return {state:input,link:{}};
 const s=structuredClone(input),c=s.crm??=blankCrm(),at=moment(c,f.at,now),id='call:'+f.id,{event,stage,task}=tools(s,c,id,at);
 const same=c.leads.filter(l=>!l.mergedInto&&key9(l.phone)===key).sort((a,b)=>b.changed.localeCompare(a.changed));
 const child=s.children.find(k=>key9(k.phone)===key);
 let l=same.find(x=>activeStage(x.stage));const link:CallLink={};
 if(!l&&(child||same.some(x=>x.stage==='won')))return {state:input,link:{child:child?.id??same.find(x=>x.stage==='won')?.childId}};
 if(!l&&f.dir==='in'){
  const lost=same.find(x=>x.stage==='lost');
  if(lost){
   // a family that was closed calls again: the lead comes back into work
   l=lost;stage(l,l.firstContact?'contact':'fresh','Повторный звонок');delete l.lostReason;delete l.lostFrom;link.reopened=true;
  }else{
   const owner=f.who&&directory(s).some(p=>p.id===f.who&&p.sales)?f.who:ownerKey,phone=normalizePhone(f.phone);
   l={id,stage:'fresh',parent:phone,phone,messenger:'',name:'',birth:'',age:'',language:'',groupId:'',desired:'',source:'Звонок',owner,created:at,changed:at,firstDue:workDue(at,c.schedule)};
   c.leads.push(l);event(l,'Новая заявка','Звонок',{to:'fresh'});task(l,'Первый ответ родителю',l.firstDue);link.created=true;
  }
 }
 if(!l)return {state:input,link:{}};
 link.lead=l.id;
 const way=f.dir==='in'?'Входящий звонок':'Исходящий звонок';
 if(f.status==='answered'){
  event(l,'Звонок','Связались · '+way+' · '+callLength(f.talk),{callId:f.id});
  l.firstAttempt??=at;l.firstContact??=at;
  if(l.stage==='fresh'||l.stage==='recall')stage(l,'contact');
  if(activeStage(l.stage))task(l,'Записать итог звонка',workDue(at,c.schedule));
 }else if(f.dir==='in'){
  // a missed call told late (the station was read later): the line says when it really was, and if the family has been
  // talked to since, nobody is asked to call back
  const late=validStamp(f.at)&&f.at<at,since=late&&c.events.some(e=>e.leadId===l!.id&&e.label==='Звонок'&&e.note.startsWith('Связались')&&e.at>f.at);
  event(l,'Пропущенный звонок',late?f.at.slice(8,10)+'.'+f.at.slice(5,7)+' '+f.at.slice(11,16):'',{callId:f.id});
  if(activeStage(l.stage)&&!since)task(l,'Перезвонить: пропущенный звонок',workDue(at,c.schedule));
 }else{
  event(l,'Звонок','Нет ответа · '+way,{callId:f.id});l.firstAttempt??=at;
  if(l.stage==='fresh')stage(l,'recall');
  const days=new Set(c.events.filter(e=>e.leadId===l!.id&&e.label==='Звонок'&&e.note.split(' · ')[0]==='Нет ответа').map(e=>e.at.slice(0,10))).size;
  if(activeStage(l.stage))task(l,days>=3?'Принять решение по заявке':'Повторить звонок',afterWorkdays(at,c.schedule));
 }
 s.audit.unshift({id,date:new Date().toISOString(),actor:'telephony',actorLabel:actor,type:'crm.call',detail:JSON.stringify({leadId:l.id,callId:f.id})});
 return {state:s,link};
}

/** What the AI heard in the call: the summary and the grade go to the call's line; with `fill` — the names, the age and the next step too. */
export function applyReview(input:State,callId:string,r:CallReview,fill:boolean,now=localNow()):State{
 const found=input.crm?.events.find(e=>e.callId===callId);
 if(!found||found.reviewed)return input;
 const s=structuredClone(input),c=s.crm!,e=c.events.find(x=>x.callId===callId)!,l=c.leads.find(x=>x.id===e.leadId&&!x.mergedInto);
 const summary=text(r.summary,500);
 e.reviewed=true;if(summary)e.note=e.note?e.note+' · '+summary:summary;
 if(typeof r.score==='number'&&Number.isFinite(r.score))e.score=Math.max(0,Math.min(100,Math.round(r.score)));
 if(!l||!fill||!activeStage(l.stage))return s;
 const {task}=tools(s,c,'review:'+callId,now);
 const parent=text(r.parent,80),child=text(r.child,80),age=text(r.age,20);
 if(parent&&(!l.parent||key9(l.parent)===key9(l.phone)))l.parent=parent;
 if(child&&!l.name)l.name=child;
 if(age&&!l.age&&!l.birth)l.age=age;
 const v=r.visit,f=r.followup;
 if(v&&validDay(v.date)&&v.date>=now.slice(0,10))task(l,'Записать на визит: '+v.date.split('-').reverse().join('.')+(validTime(v.time)?' '+v.time:'')+' (договорились по телефону)',workDue(now,c.schedule));
 else if(f&&validDay(f.date)){
  const due=f.date+'T'+(validTime(f.time)?f.time:c.schedule.open);
  task(l,(f.who==='pt'?'Родитель обещал перезвонить':'Перезвонить')+(text(f.note,120)?': '+text(f.note,120):''),due>now?due:workDue(now,c.schedule));
 }
 l.changed=now;
 return s;
}

/** What the grader is told about the kindergarten: its name, groups with free seats, the usual tariffs. */
export function gardenFacts(s:State){
 const lines=[s.settings.address?'Адрес: '+s.settings.address:'',s.settings.phone?'Телефон: '+s.settings.phone:''].filter(Boolean);
 const groups=s.groups.map(g=>{const busy=s.children.filter(k=>k.groupId===g.id&&k.status==='Посещает').length;return `- ${g.name}${g.age?' ('+g.age+')':''}: мест ${g.capacity}, свободно ${Math.max(0,g.capacity-busy)}`;});
 if(groups.length)lines.push('Группы:',...groups);
 const fees=[...new Set(s.children.filter(k=>k.status==='Посещает'&&k.plan==='Месячный'&&k.fee>0).map(k=>Number(k.fee)))].sort((a,b)=>a-b);
 if(fees.length)lines.push('Месячная плата у нынешних воспитанников: '+(fees.length>1?'от '+fees[0]+' до '+fees[fees.length-1]:fees[0])+' сум');
 return {name:String(s.settings.name||'NAMUNA BABY'),text:lines.join('\n')||'(подробных сведений нет)'};
}
