import type {State} from './model.ts';
import {activeStage,blankCrm,historyStage,paidDate,stageNames,stages,visitAt,workElapsed,type Lead,type Stage} from './crm-data.ts';
export type ReportFilter={start:string;end:string;cutoff:string;owner:string;group:string;source:string;nowLimit:string};
export type ReportLine={label:string;value:number|null;unit:'count'|'percent'|'minutes'|'sum';ids:string[];kind:'leads'|'visits'|'money'};
const fraction=(a:number,b:number)=>b?Math.round(a*1000/b)/10:null;
export function salesReport(s:State,f:ReportFilter,withFinance:boolean){
 const c=s.crm??blankCrm(),day=f.cutoff;
 const matches=(l:Lead)=>(!f.owner||l.owner===f.owner)&&(!f.group||l.groupId===f.group)&&(!f.source||l.source===f.source)&&(!l.mergedInto||(l.mergedAt??'').slice(0,10)>day);
 const all=c.leads.filter(matches),cohort=all.filter(l=>l.created.slice(0,10)>=f.start&&l.created.slice(0,10)<=f.end&&l.created.slice(0,10)<=day);
 const ids=(rows:Lead[])=>rows.map(l=>l.id);
 const stagesReached=(l:Lead)=>c.events.filter(e=>e.leadId===l.id&&e.to&&e.at.slice(0,10)<=day).slice().reverse().map(e=>e.to!);
 const won=cohort.filter(l=>stagesReached(l).includes('won'));
 const paid=won.filter(l=>paidDate(s,l.id,day));
 const leadById=new Map(c.leads.map(l=>[l.id,l]));
 const vis=c.visits.filter(v=>v.kind==='trial'&&v.date>=f.start&&v.date<=f.end&&v.date<=day&&v.created.slice(0,10)<=day&&(!f.group||v.groupId===f.group)).filter(v=>{
  const l=leadById.get(v.leadId);return l&&matches({...l,groupId:v.groupId});
 });
 const attended=vis.filter(v=>visitAt(c,v,day)==='came'),missed=vis.filter(v=>visitAt(c,v,day)==='missed');
 const pending=vis.filter(v=>visitAt(c,v,day)==='planned'&&v.date+'T'+v.time<=f.nowLimit);
 const attempts=cohort.filter(l=>l.firstAttempt&&l.firstAttempt.slice(0,10)<=day);
 const elapsed=cohort.filter(l=>l.firstDue<=f.nowLimit),timely=elapsed.filter(l=>l.firstAttempt&&l.firstAttempt<=l.firstDue);
 const row=(label:string,value:number|null,unit:ReportLine['unit'],ids:string[],kind:ReportLine['kind']='leads'):ReportLine=>({label,value,unit,ids,kind});
 const metrics=[row('Обращения',cohort.length,'count',ids(cohort)),row('Зачисления',won.length,'count',ids(won)),row('С первой оплатой',paid.length,'count',ids(paid)),
 row('Конверсия в зачисление',fraction(won.length,cohort.length),'percent',ids(won)),row('Доля первых оплат',fraction(paid.length,won.length),'percent',ids(paid)),
 row('Явка на пробный день',fraction(attended.length,attended.length+missed.length),'percent',attended.map(v=>v.id),'visits'),
 row('Неявки на пробный день',missed.length,'count',missed.map(v=>v.id),'visits'),row('Визиты без результата',pending.length,'count',pending.map(v=>v.id),'visits'),
 row('Минут до первой попытки',attempts.length?Math.round(attempts.reduce((n,l)=>n+workElapsed(l.created,l.firstAttempt!,c.schedule),0)/attempts.length):null,'minutes',ids(attempts)),
 row('Первый ответ в срок',fraction(timely.length,elapsed.length),'percent',ids(timely))];
 const reached=stages.map(stage=>{const ls=cohort.filter(l=>stagesReached(l).includes(stage));return row(stageNames[stage],ls.length,'count',ids(ls))});
 const open=stages.filter(activeStage).map(stage=>{const ls=all.filter(l=>historyStage(c,l,day)===stage);return row(stageNames[stage],ls.length,'count',ids(ls))});
 const lost=new Map<string,string[]>();for(const l of cohort){if(historyStage(c,l,day)!=='lost')continue;
  const event=c.events.find(e=>e.leadId===l.id&&e.to==='lost'&&e.at.slice(0,10)<=day);
  const key=(event?.note.split(' · ')[0]||l.lostReason||'Другое')+' · '+stageNames[event?.from??l.lostFrom??'contact'];
  if(!lost.has(key))lost.set(key,[]);lost.get(key)!.push(l.id);}
 const losses=[...lost].map(([label,ls])=>row(label,ls.length,'count',ls));
 const sources=[...new Set(cohort.map(l=>l.source))].map(label=>{const ls=cohort.filter(l=>l.source===label);const success=won.filter(l=>l.source===label);return {source:label,total:ls.length,won:success.length,paid:paid.filter(l=>l.source===label).length,percent:fraction(success.length,ls.length),ids:ids(ls),wonIds:ids(success),paidIds:ids(paid.filter(l=>l.source===label))};});
 if(withFinance){
  const matched=new Set(all.map(l=>l.id));
  const lines=s.ledger.filter(x=>['payment','refund'].includes(x.type)&&x.date>=f.start&&x.date<=f.end&&x.date<=day&&(!x.void||x.voidedAt?.slice(0,10)>day)&&
   ((!f.owner&&!f.group&&!f.source)||matched.has(x.enrollmentId)&&(!x.linkedAt||x.linkedAt.slice(0,10)<=day)));
  metrics.push(row('Чистые поступления',lines.reduce((n,x)=>n+(x.type==='refund'?-x.amount:x.amount),0),'sum',lines.map(x=>x.id),'money'));
 }
 function transition(from:Stage,to:Stage){const base=cohort.filter(l=>stagesReached(l).includes(from));
  const pass=base.filter(l=>{const history=stagesReached(l);return history.slice(history.indexOf(from)+1).includes(to)});
  return row('Переход между этапами',fraction(pass.length,base.length),'percent',ids(pass));}
 return {metrics,reached,open,losses,sources,transition,cohort};
}
