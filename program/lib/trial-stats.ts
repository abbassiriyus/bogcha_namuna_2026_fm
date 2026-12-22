import type {State} from './model.ts';
import {blankCrm,paidDate,stageNames,type Lead} from './crm-data.ts';

/* «Пробные дни»: how many children came for a trial day in each group during a period and how many of them stayed.
   A trial child = a CRM deal with at least one «Пробный день» that took place (status «Состоялся») in the period.
   It counts for the group of its last trial day in the period, and so for that group's teacher.
   Outcome, as the deal stands now:
   kept    — enrolled («Зачислен») and the child still attends;
   left    — enrolled, but the child card is now «Выбыл»;
   lost    — the deal was closed without enrolment («Закрыто»), with its reason;
   pending — the family has not decided yet (any open stage, the waiting list included).
   Retention = kept / (kept + left + lost): only families that have decided. */
export type TrialOutcome='kept'|'left'|'lost'|'pending';
export type TrialChild={leadId:string;name:string;groupId:string;days:string[];outcome:TrialOutcome;stage:string;reason:string;paid:boolean;decisionDays:number|null;joinedGroup:string};
export type TrialCounts={came:number;kept:number;left:number;lost:number;pending:number;missed:number;upcoming:number;rate:number|null;avgDays:number|null};
export type TrialGroup=TrialCounts&{groupId:string;name:string;teacher:string;children:TrialChild[];reasons:[string,number][]};
export type TrialTeacher=TrialCounts&{teacher:string;groups:string[]};

const dayCount=(a:string,b:string)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);
export const retention=(kept:number,decided:number)=>decided?Math.round(kept*1000/decided)/10:null;

function counts(children:TrialChild[],missed:number,upcoming:number):TrialCounts{
 const n=(o:TrialOutcome)=>children.filter(c=>c.outcome===o).length,kept=n('kept'),left=n('left'),lost=n('lost');
 const timed=children.filter(c=>c.decisionDays!==null);
 return {came:children.length,kept,left,lost,pending:n('pending'),missed,upcoming,rate:retention(kept,kept+left+lost),
  avgDays:timed.length?Math.round(timed.reduce((s,c)=>s+c.decisionDays!,0)*10/timed.length)/10:null};
}

export function trialStats(s:State,f:{start:string;end:string;today:string}){
 const c=s.crm??blankCrm(),end=f.end<f.today?f.end:f.today;
 const leads=new Map(c.leads.filter(l=>!l.mergedInto).map(l=>[l.id,l]));
 const inPeriod=c.visits.filter(v=>v.kind==='trial'&&v.date>=f.start&&v.date<=f.end&&leads.has(v.leadId));
 const childOf=(l:Lead)=>{const k=l.childId?s.children.find(x=>x.id===l.childId):undefined;return k?{status:String(k.status),groupId:String(k.groupId)}:c.childOf?.[l.id];};
 const byLead=new Map<string,typeof inPeriod>();
 for(const v of inPeriod){if(!byLead.has(v.leadId))byLead.set(v.leadId,[]);byLead.get(v.leadId)!.push(v)}
 const children:TrialChild[]=[],missed=new Map<string,number>(),upcoming=new Map<string,number>(),bump=(m:Map<string,number>,g:string)=>m.set(g,(m.get(g)??0)+1);
 for(const [leadId,vs] of byLead){
  const l=leads.get(leadId)!,came=vs.filter(v=>v.status==='came').sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
  if(!came.length){
   const next=vs.find(v=>v.status==='planned'&&v.date>=f.today);
   if(next)bump(upcoming,next.groupId);else if(vs.some(v=>v.status==='missed'||v.status==='planned'))bump(missed,vs[vs.length-1].groupId);
   continue;
  }
  if(came[0].date>end)continue;
  const first=came[0].date,groupId=came[came.length-1].groupId,kid=l.stage==='won'?childOf(l):undefined;
  const outcome:TrialOutcome=l.stage==='won'?(kid?.status==='Выбыл'?'left':'kept'):l.stage==='lost'?'lost':'pending';
  const closed=outcome==='lost'?c.events.find(e=>e.leadId===l.id&&e.to==='lost')?.at.slice(0,10):undefined;
  const decided=outcome==='kept'||outcome==='left'?l.enrolledAt?.slice(0,10):closed;
  children.push({leadId,name:l.name||l.parent||'—',groupId,days:came.map(v=>v.date),outcome,stage:stageNames[l.stage],
   reason:outcome==='lost'?(c.events.find(e=>e.leadId===l.id&&e.to==='lost')?.note.split(' · ')[0]||l.lostReason||'Другое'):'',
   paid:outcome!=='pending'&&outcome!=='lost'&&Boolean(paidDate(s,l.id)),decisionDays:decided&&decided>=first?dayCount(first,decided):null,
   joinedGroup:kid&&kid.groupId!==groupId?kid.groupId:''});
 }
 children.sort((a,b)=>b.days[0].localeCompare(a.days[0]));
 const groups:TrialGroup[]=s.groups.map(g=>{
  const own=children.filter(x=>x.groupId===g.id),why=new Map<string,number>();
  for(const x of own)if(x.reason)why.set(x.reason,(why.get(x.reason)??0)+1);
  return {groupId:g.id,name:String(g.name),teacher:String(g.teacher??'').trim(),children:own,reasons:[...why].sort((a,b)=>b[1]-a[1]),...counts(own,missed.get(g.id)??0,upcoming.get(g.id)??0)};
 });
 const names=[...new Set(groups.map(g=>g.teacher||'—'))];
 const teachers:TrialTeacher[]=names.map(t=>{const gs=groups.filter(g=>(g.teacher||'—')===t);
  return {teacher:t,groups:gs.map(g=>g.name),...counts(gs.flatMap(g=>g.children),gs.reduce((n,g)=>n+g.missed,0),gs.reduce((n,g)=>n+g.upcoming,0))};})
  .filter(t=>t.came||t.missed||t.upcoming)
  .sort((a,b)=>Number((b.kept+b.left+b.lost)>=MIN_DECIDED)-Number((a.kept+a.left+a.lost)>=MIN_DECIDED)||(b.rate??-1)-(a.rate??-1)||b.kept-a.kept||b.came-a.came);
 const total=counts(children,[...missed.values()].reduce((a,b)=>a+b,0),[...upcoming.values()].reduce((a,b)=>a+b,0));
 return {groups,teachers,total,children};
}
/** Fewer decided families than this make a percentage too shaky to rank a teacher by. */
export const MIN_DECIDED=3;
