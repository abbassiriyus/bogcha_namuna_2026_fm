import type {Row, State} from './model';
import type {Viewer} from './roles';

export const ownerKey = '@owner';
export const stageNames = {fresh:'Новая заявка',recall:'Перезвонить',contact:'На связи',booked:'Визит назначен',noshow:'Не пришёл',visited:'Визит состоялся',paper:'Оформление',won:'Зачислен',wait:'Лист ожидания',lost:'Закрыта без зачисления'} as const;
export type Stage = keyof typeof stageNames;
export const stages = Object.keys(stageNames) as Stage[];
export const activeStage = (stage:Stage) => stage !== 'won' && stage !== 'lost';
export const sources = ['Не указан','Instagram','Telegram','Рекомендация','Проходили мимо','Сайт','Реклама','Звонок','Другой источник'];
export const reasons = ['Цена','График','Местоположение','Выбрали другой сад','Нет места','Нет ответа после попыток','Другое'];
export const visitKinds = {tour:'Экскурсия',trial:'Пробный день'} as const;
export const resultNames = {planned:'Запланирован',came:'Состоялся',missed:'Неявка',cancelled:'Отменён',moved:'Перенесён'} as const;
export type VisitResult = keyof typeof resultNames;
export type Lead = {
 id:string; stage:Stage; parent:string; phone:string; messenger:string; name:string; birth:string; age:string;
 language:string; groupId:string; desired:string; source:string; owner:string; created:string; changed:string;
 firstDue:string; firstAttempt?:string; firstContact?:string; childId?:string; enrolledAt?:string; start?:string;
 lostReason?:string; lostFrom?:Stage; mergedInto?:string; mergedAt?:string; decision?:string;
};
export type Visit = {id:string; leadId:string; kind:keyof typeof visitKinds; groupId:string; date:string; time:string;
 host:string; status:VisitResult; note:string; created:string; changed:string; replaces?:string; reason?:string};
export type Task = {id:string;leadId:string;owner:string;label:string;due:string;done:boolean;visitId?:string;/** set by the telephone, not by a person */auto?:boolean};
export type Entry = {id:string;leadId:string;at:string;actor:string;label:string;note:string;from?:Stage;to?:Stage;visitId?:string;status?:VisitResult;/** a telephone call (the calls service keeps its recording and analysis) */callId?:string;score?:number;reviewed?:boolean};
export type Schedule = {days:number[];open:string;close:string;minutes:number;followDays:number;waitDays:number;holidays:string[]};
export type Person = {id:string;name:string;groups?:string[];sales:boolean;host:boolean};
export type Crm = {leads:Lead[];visits:Visit[];tasks:Task[];events:Entry[];schedule:Schedule;paymentHistory?:Row[];people?:Person[];candidateCards?:Row[];paidDates?:Record<string,string>;/** for report readers without the children list: the enrolled child's state, by deal */childOf?:Record<string,{status:string;groupId:string}>};
export const defaultSchedule=():Schedule=>({days:[1,2,3,4,5],open:'09:00',close:'18:00',minutes:15,followDays:1,waitDays:7,holidays:[]});
export const blankCrm=():Crm=>({leads:[],visits:[],tasks:[],events:[],schedule:defaultSchedule()});
export const staffKey=(v:Viewer)=>v.kind==='admin'?ownerKey:v.staffId??'';
export const guestId=(leadId:string)=>'guest:'+leadId;
export const localNow=(date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date).replace(' ','T');
export const shiftDay=(day:string,days:number)=>new Date(Date.parse(day+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
export const validDay=(day:unknown):day is string=>typeof day==='string' && /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day;
export const validTime=(t:unknown):t is string=>typeof t==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
export const validStamp=(t:unknown):t is string=>typeof t==='string'&& t.length===16 && t[10]==='T' && validDay(t.slice(0,10))&&validTime(t.slice(11));
const workday=(day:string,s:Schedule)=>s.days.includes(new Date(day+'T00:00:00Z').getUTCDay())&&!s.holidays.includes(day);
const ordinal=(t:string)=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
const clock=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
export function workDue(start:string,s:Schedule,minutes=s.minutes){
 let day=start.slice(0,10),time=ordinal(start.slice(11)),remaining=minutes;
 const opening=ordinal(s.open),closing=ordinal(s.close);
 for(;;day=shiftDay(day,1),time=opening){
  if(!workday(day,s))continue;
  const from=Math.max(time,opening);
  if(from>=closing)continue;
  if(remaining<=closing-from)return day+'T'+clock(from+remaining);
  remaining-=closing-from;
 }
}
export function workElapsed(a:string,b:string,s:Schedule){
 if(b<=a)return 0;
 let n=0;
 for(let day=a.slice(0,10);day<=b.slice(0,10);day=shiftDay(day,1)){
  if(!workday(day,s))continue;
  const from=Math.max(ordinal(s.open),day===a.slice(0,10)?ordinal(a.slice(11)):0);
  const to=Math.min(ordinal(s.close),day===b.slice(0,10)?ordinal(b.slice(11)):1440);
  n+=Math.max(0,to-from);
 }
 return n;
}
export function afterWorkdays(start:string,s:Schedule,count=s.followDays){
 let day=start.slice(0,10);
 for(let i=0;i<count;){day=shiftDay(day,1);if(workday(day,s))i++}
 return day+'T'+s.close;
}
export const normalizePhone=(value:string)=>{const d=value.replace(/\D/g,'');return !d?'':d.length===9?'+998'+d:'+'+d;};
export const fold=(s:string)=>(s||'').trim().toLocaleLowerCase().replace(/\s+/g,' ');
export const sameContact=(a:{phone:string;messenger:string},b:{phone:string;messenger:string})=>Boolean((a.phone&&normalizePhone(a.phone)===normalizePhone(b.phone))||(a.messenger&&fold(a.messenger)===fold(b.messenger)));
export function directory(s:State):Person[]{
 if(s.crm?.people)return s.crm.people;
 const book=s.access;
 return [{id:ownerKey,name:'Администратор',sales:true,host:true},...s.staff.filter(x=>x.status==='Работает').map(person=>{
  const member=book?.members.find(m=>m.staffId===person.id),role=book?.roles.find(r=>r.id===member?.roleId);
  return {id:String(person.id),name:String(person.name),sales:role?.rights.crm==='edit',host:role?.rights.crmVisits==='edit',groups:member?.groupIds??[]};
 }).filter(p=>p.sales||p.host)];
}
export function eligibleHost(s:State,id:string,group:string){return directory(s).some(p=>p.id===id&&p.host&&(p.id===ownerKey||p.groups?.includes(group)));}
export function firstPayment(s:State,leadId:string,cutoff='9999-12-31'){
 return s.ledger.filter(x=>x.enrollmentId===leadId&&x.type==='payment'&&x.amount>0&&x.date<=cutoff
  &&(!x.linkedAt||x.linkedAt.slice(0,10)<=cutoff)&&(!x.void||x.voidedAt?.slice(0,10)>cutoff))
  .sort((a,b)=>a.date.localeCompare(b.date)||String(a.recordedAt??'').localeCompare(String(b.recordedAt??'')))[0];
}
export function paidDate(s:State,leadId:string,cutoff='9999-12-31'){
 const history=s.crm?.paymentHistory;
 if(history)return history.filter(x=>x.enrollmentId===leadId&&x.date<=cutoff&&(!x.linkedAt||x.linkedAt.slice(0,10)<=cutoff)&&(!x.void||x.voidedAt?.slice(0,10)>cutoff)).map(x=>x.date as string).sort()[0]??'';
 const d=firstPayment(s,leadId,cutoff)?.date??s.crm?.paidDates?.[leadId];return d&&d<=cutoff?d:'';
}
export function nextTask(crm:Crm,id:string){return crm.tasks.filter(t=>t.leadId===id&&!t.done).sort((a,b)=>a.due.localeCompare(b.due))[0];}
export function visitAt(crm:Crm,v:Visit,cutoff:string):VisitResult|undefined{
 if(v.created.slice(0,10)>cutoff)return;
 return crm.events.find(e=>e.visitId===v.id&&e.status&&e.at.slice(0,10)<=cutoff)?.status??'planned';
}
export function historyStage(crm:Crm,l:Lead,cutoff:string):Stage|undefined{
 if(l.created.slice(0,10)>cutoff)return;
 return crm.events.find(e=>e.leadId===l.id&&e.to&&e.at.slice(0,10)<=cutoff)?.to??'fresh';
}
export function enrollmentOptions(s:State,childId:string){
 return (s.crm?.leads??[]).filter(l=>l.stage==='won'&&l.childId===childId&&!l.mergedInto).sort((a,b)=>(b.start??'').localeCompare(a.start??''));
}
export const trialVisits=(s:State)=>s.crm?.visits.filter(v=>v.kind==='trial'&&!['moved','cancelled'].includes(v.status))??[];
export function calendarRows(s:State,period:string){
 const visits=trialVisits(s).filter(v=>v.date.startsWith(period)),crm=s.crm;
 if(!crm||!visits.length)return {children:s.children,attendance:s.attendance};
 const children:Row[]=s.children.map((c):Row=>({...c,trialDays:{} as Record<string,string>})), rows=new Map<string,Row>(children.map(c=>[c.id,c]));
 const byVisit=new Map<string,string>();
 for(const v of visits){
  const l=crm.leads.find(x=>x.id===v.leadId);if(!l||l.mergedInto)continue;
  const child=l.childId&&rows.get(l.childId);
  const id=child&&child.groupId===v.groupId?child.id:guestId(l.id)+'/'+v.groupId;
  let row=rows.get(id);
  if(!row){row={id,name:l.name,groupId:v.groupId,guest:true,start:v.date,status:'Гость',trialDays:{},plan:'За день',fee:0,discount:0};rows.set(id,row)}
  row.trialDays[v.date]=v.id;byVisit.set(v.id,id);
 }
 return {children:[...rows.values()],attendance:s.attendance.map(m=>byVisit.has(m.visitId)?{...m,childId:byVisit.get(m.visitId)}:m)};
}
