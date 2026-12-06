import type {State} from './model';
import {blankCrm,localNow,ownerKey,shiftDay,stageNames,workDue,type Lead,type Stage} from './crm-data.ts';
export function addSalesDemo(s:State){
 const c=s.crm=blankCrm(),now=localNow(),day=now.slice(0,10),prev=shiftDay(day,-1);
 const samples:[string,string,Stage,string][]=[['Ali','Dilbar','fresh','Instagram'],['Nargiza','Zarina','contact','Telegram'],['Kamron','Nodira','booked','Рекомендация'],['Amira','Malika','visited','Сайт'],['Umar','Dilshod','paper','Проходили мимо'],['Madinabonu','Nasiba','wait','Instagram']];
 samples.forEach(([name,parent,stage,source],index)=>{
  const id='sample-lead-'+index,groupId=s.groups[index%s.groups.length].id,created=prev+'T10:15';
  const l:Lead={id,stage,name,parent,age:'4',birth:'',phone:'+99800000000'+index,messenger:'',language:'O‘zbekcha',source,owner:index===1?'s1':ownerKey,groupId,desired:'',created,firstDue:workDue(created,c.schedule),changed:now};
  c.leads.push(l);c.events.unshift({id:id+'-new',leadId:id,at:created,label:stageNames.fresh,actor:'Администратор',note:'',to:'fresh'});
  if(stage!=='fresh'){l.firstAttempt=prev+'T10:20';l.firstContact=l.firstAttempt;c.events.unshift({id:id+'-stage',leadId:id,at:now,label:stageNames[stage],actor:'Администратор',note:'',from:'fresh',to:stage});}
  if(stage==='booked'||stage==='visited'){
   const host='s0';const visit={id:id+'-visit',leadId:id,kind:'trial' as const,date:stage==='booked'?day:prev,time:'10:00',host,groupId:s.groups[0].id,note:'',status:stage==='booked'?'planned' as const:'came' as const,created,changed:now};l.groupId=visit.groupId;c.visits.push(visit);
   c.events.unshift({id:id+'-visit-event',leadId:id,visitId:visit.id,at:stage==='booked'?now:prev+'T10:40',actor:'Администратор',label:'Пробный день',status:visit.status,note:''});
   if(visit.status==='came')s.attendance.push({childId:'guest:'+id,visitId:visit.id,date:visit.date,groupId:visit.groupId,status:'Пробный день'});
  }
  c.tasks.push({id:id+'-task',leadId:id,owner:l.owner,label:['Первый ответ родителю','Связаться с родителем','Подтвердить визит','Узнать решение после визита','Проверить данные','Проверить место в группе'][index],due:(index===0?prev:day)+'T16:00',done:false,...(stage==='booked'?{visitId:id+'-visit'}:{})});
 });
 return s;
}
