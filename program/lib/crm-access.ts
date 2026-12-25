import type {Row,State} from './model';
import {reduce} from './model.ts';
import {mayRead,mayWrite,type Viewer} from './roles.ts';
import {assignedVisit,limitedGroups,mutateCrm} from './crm-actions.ts';
import {blankCrm,directory,firstPayment,fold,guestId,normalizePhone,staffKey,trialVisits,type Crm,type Lead} from './crm-data.ts';

export function crmScope(s:State,viewer:Viewer,result:State){
 const source=s.crm??blankCrm(),read=(section:string)=>mayRead(viewer,section);
 const mine=source.leads.filter(l=>(read('crm')||read('crmEnroll'))&&l.owner===staffKey(viewer));
 const mineIds=new Set(mine.map(l=>l.id)),canReport=read('crmReports'),finance=read('finance');
 const myVisits=source.visits.filter(v=>assignedVisit(viewer,v)||mineIds.has(v.leadId));
 const visits=canReport?source.visits:myVisits,visitLeads=new Set(visits.map(v=>v.leadId));
 const minimal=(l:Lead):Lead=>({...l,parent:'',phone:'',messenger:'',age:'',birth:'',desired:'',language:'',decision:undefined});
 const leads=source.leads.flatMap(l=>{
  if(mineIds.has(l.id))return [l];
  if(visitLeads.has(l.id)||finance&&l.stage==='won'||canReport){
   const compact=minimal(l);
   if(myVisits.some(v=>v.leadId===l.id)){compact.parent=l.parent;compact.phone=l.phone}
   if(!canReport){compact.source='';compact.lostReason=undefined;compact.lostFrom=undefined;compact.firstAttempt=undefined;compact.firstContact=undefined}
   return [compact];
  }return [];
 });
 if(!['crm','crmEnroll','crmReports','crmVisits','finance','attendance'].some(read))return;
 const ids=new Set(leads.map(l=>l.id)),visIds=new Set(visits.map(v=>v.id));
 const c:Crm={leads,visits:visits.map(v=>mineIds.has(v.leadId)||assignedVisit(viewer,v)?v:{...v,note:'',reason:''}),
  tasks:source.tasks.filter(t=>mineIds.has(t.leadId)),
  events:source.events.filter(e=>mineIds.has(e.leadId)||canReport&&ids.has(e.leadId)||e.visitId&&visIds.has(e.visitId)).map(e=>mineIds.has(e.leadId)?e:{...e,note:'',actor:''}),
  schedule:source.schedule,paidDates:{},people:directory(s)};
 if(canReport)c.tasks.push(...source.tasks.filter(t=>!mineIds.has(t.leadId)).map(t=>({...t,label:'Следующее действие'})));
 if(read('crmEnroll')){
  c.candidateCards=s.children.flatMap(k=>{const forLeads=mine.filter(l=>Boolean(k.phone&&normalizePhone(k.phone)===l.phone)||l.birth&&l.birth===k.birth&&fold(l.name)===fold(k.name)).map(l=>l.id);
   return forLeads.length?[{id:k.id,name:k.name,birth:k.birth,status:k.status,forLeads}]:[]});
 }
 for(const l of leads)if(mineIds.has(l.id)||canReport||finance){const pay=firstPayment(s,l.id);if(pay)c.paidDates![l.id]=pay.date}
 if(canReport&&!finance)c.paymentHistory=s.ledger.filter(x=>ids.has(x.enrollmentId)&&x.type==='payment'&&x.amount>0).map(x=>({enrollmentId:x.enrollmentId,date:x.date,linkedAt:x.linkedAt,void:x.void,voidedAt:x.voidedAt}));
 if(canReport)c.childOf=Object.fromEntries(leads.flatMap(l=>{const k=l.stage==='won'&&l.childId?s.children.find(x=>x.id===l.childId):undefined;return k?[[l.id,{status:String(k.status),groupId:String(k.groupId)}]]:[]}));
 if(!read('crm')&&!read('crmEnroll')&&!canReport)c.people=c.people?.filter(p=>p.id===staffKey(viewer));
 result.crm=c;
 if(read('crm')||read('crmEnroll')||read('crmVisits')||canReport){
  const all=read('crm')||read('crmEnroll')||canReport;
  if(!result.groups.length)result.groups=s.groups.filter(g=>all||viewer.groupIds?.includes(g.id)).map(g=>canReport?{id:g.id,name:g.name,teacher:g.teacher}:{id:g.id,name:g.name});
 }
 // A general attendance clerk also needs the trial roster, without marketing or family contacts.
 if(read('attendance')&&!limitedGroups(viewer)){
  for(const v of trialVisits(s)){
   if(!c.visits.some(x=>x.id===v.id))c.visits.push({...v,note:'',reason:''});
   const l=source.leads.find(x=>x.id===v.leadId);
   if(l&&!ids.has(l.id)){c.leads.push(minimal(l));ids.add(l.id)}
  }
 }
}
export function rosterScope(s:State,viewer:Viewer,result:State){
 if(!limitedGroups(viewer))return;
 const groups=new Set(viewer.groupIds??[]),children=new Set(s.children.filter(k=>groups.has(k.groupId)).map(k=>k.id));
 if(!mayRead(viewer,'finance'))result.children=result.children.filter(k=>children.has(k.id));
 if(!mayRead(viewer,'finance')&&!mayRead(viewer,'crm')&&!mayRead(viewer,'crmReports'))result.groups=result.groups.filter(g=>groups.has(g.id));
 result.attendance=result.attendance.filter(a=>{
  if(a.visitId){const v=s.crm?.visits.find(v=>v.id===a.visitId);return v&&assignedVisit(viewer,v)}
  return children.has(a.childId);
 });
 if(result.groupSizes)result.groupSizes=Object.fromEntries(Object.entries(result.groupSizes).filter(([id])=>groups.has(id)));
 if(result.portionsByDate){result.portionsByDate={};for(const a of s.attendance){if(!['Пробный день','Присутствует'].includes(a.status))continue;
  const v=a.visitId&&s.crm?.visits.find(v=>v.id===a.visitId);if(v?assignedVisit(viewer,v):children.has(a.childId))result.portionsByDate[a.date]=(result.portionsByDate[a.date]??0)+1}}
}
export function scopedCoreAllowed(s:State,v:Viewer,action:Row){
 if(!limitedGroups(v))return true;
 const allowed=new Set(v.groupIds??[]),p=action.payload??{};
 if(action.type==='save'&&['children','groups'].includes(p.entity)){
  const existing=s[p.entity==='children'?'children':'groups'].find(x=>x.id===p.row?.id);
  return p.entity==='groups'?Boolean(existing&&allowed.has(existing.id)):allowed.has(p.row?.groupId)&&(!existing||allowed.has(existing.groupId));
 }
 if(action.type==='groupSeats')return allowed.has(p.groupId);
 if(action.type==='arrival')return allowed.has(s.children.find(k=>k.id===p.childId)?.groupId);
 if(action.type==='iq')return allowed.has(s.children.find(k=>k.id===p.childId)?.groupId);
 if(action.type==='health')return Array.isArray(p.rows)&&p.rows.every((r:Row)=>allowed.has(s.children.find(k=>k.id===r?.childId)?.groupId));
 return true;
}
export function applyAttendance(s:State,v:Viewer,action:Row,actor:string){
 const p=action.payload??{},ids=p.children;
 if(!Array.isArray(ids))throw new Error('Ребёнок не найден');
 const c=s.crm??blankCrm(),visits=trialVisits(s).filter(x=>x.date===p.date),regular:string[]=[];
 const target=[];
 for(const id of new Set<string>(ids)){
  const match=visits.find(x=>{const l=c.leads.find(l=>l.id===x.leadId);return l&&(id===guestId(l.id)+'/'+x.groupId||l.childId===id)});
  if(match){
   if(limitedGroups(v)&&!assignedVisit(v,match))throw new Error('Недостаточно прав для этого действия');
   if(p.keepTrialDays&&p.status==='Присутствует')continue;
   if(!['Пробный день','Не отмечен'].includes(p.status))throw new Error('Выберите отметку пробного дня');
   target.push(match);
  }else{
   const child=s.children.find(k=>k.id===id);
   if(limitedGroups(v)&&(!child||!v.groupIds?.includes(child.groupId)))throw new Error('Недостаточно прав для этого действия');
   regular.push(id);
  }
 }
 if(s.audit.some(e=>e.id===action.id))return structuredClone(s);
 let next=s;
 if(regular.length||!target.length)next=reduce(s,{...action,payload:{...p,children:regular}},actor);
 for(const visit of target){
  // General attendance edit rights cover attendance only; the acting identity remains in the history.
  next=mutateCrm(next,v,{id:action.id+'/trial/'+visit.id,type:'crm.result',payload:{visitId:visit.id,status:p.status==='Пробный день'?'came':'planned'}},actor,undefined,true);
 }
 if(!next.audit.some(x=>x.id===action.id)){next=structuredClone(next);next.audit.unshift({id:action.id,date:new Date().toISOString(),type:'attendance',actor,detail:JSON.stringify(p)})}
 return next;
}
