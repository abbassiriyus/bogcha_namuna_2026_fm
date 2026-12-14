import {reduce,type State,type Row} from './model.ts';
import {mayRead,mayWrite,type Viewer} from './roles.ts';
import {activeStage,afterWorkdays,blankCrm,directory,eligibleHost,enrollmentOptions,fold,guestId,localNow,workElapsed,normalizePhone,ownerKey,reasons,resultNames,sameContact,shiftDay,sources,staffKey,stages,stageNames,validDay,validStamp,validTime,visitKinds,workDue,type Crm,type Entry,type Lead,type Stage,type Visit,type VisitResult} from './crm-data.ts';

function must(ok:unknown,message:string):asserts ok {if(!ok)throw new Error(message)}
function text(v:unknown,max=250){must(v==null||typeof v==='string'&&v.length<=max,'Проверьте поля');return (v??'').toString().trim()}
const owns=(v:Viewer,l:Lead)=>v.kind==='admin'||(mayRead(v,'crm')||mayWrite(v,'crmEnroll'))&&l.owner===staffKey(v);
export const assignedVisit=(v:Viewer,x:Visit)=>v.kind==='admin'||(mayRead(v,'crmVisits')&&x.host===staffKey(v)&&Boolean(v.groupIds?.includes(x.groupId)));
export const limitedGroups=(v:Viewer)=>v.kind==='staff'&&(Boolean(v.rights.crmVisits)||v.groupIds!==undefined||/^(воспитатель|tarbiyachi)$/i.test(v.roleName));
const permittedGroup=(s:State,id:string)=>s.groups.some(g=>g.id===id);
const validPhone=(s:string)=>/^\+\d{9,15}$/.test(s);
const marker=(crm:Crm,l:Lead)=>l.childId||guestId(l.id);

export function mutateCrm(input:State,viewer:Viewer,action:Row,actor:string,now=localNow(),attendanceEdit=false):State{
 const s=structuredClone(input),c=s.crm??=blankCrm(),p=action.payload??{},op=action.type as string,id=action.id;
 must(typeof id==='string'&&id.length>5&&id.length<=100,'Некорректный идентификатор');
 if(s.audit.some(a=>a.id===id))return s;
 const admin=viewer.kind==='admin', me=staffKey(viewer),day=now.slice(0,10);
 const audit=()=>{s.audit.unshift({id,date:new Date().toISOString(),actor,actorLabel:viewer.name,type:op,detail:JSON.stringify({leadId:p.leadId??'',visitId:p.visitId??''})});return s};
 const event=(l:Lead,label:string,note='',extra:Partial<Entry>={})=>{
  c.events.unshift({id:id+'/'+c.events.length,leadId:l.id,at:now,actor:viewer.name,label,note,...extra});l.changed=now;
 };
 const finishTasks=(l:Lead,visitId?:string)=>{for(const t of c.tasks)if(t.leadId===l.id&&!t.done&&(!visitId||t.visitId===visitId))t.done=true};
 const task=(l:Lead,label:string,due:string,visitId?:string)=>{
  must(Boolean(label)&&validStamp(due),'Укажите следующее действие и срок');
  // Keep one current next contact; visit reminders belong to their individual appointment.
  for(const t of c.tasks)if(t.leadId===l.id&&!t.done&&t.visitId===visitId)t.done=true;
  c.tasks.push({id:id+'/task/'+c.tasks.length,leadId:l.id,owner:l.owner,label,due,done:false,visitId});
 };
 const stage=(l:Lead,to:Stage,note='')=>{if(l.stage!==to){const from=l.stage;l.stage=to;event(l,stageNames[to],note,{from,to})}};
 const confirmOpen=(date:string)=>must(!s.closed.includes(date.slice(0,7)),'Месяц закрыт. Откройте его в настройках.');
 const setVisit=(l:Lead,v:Visit,status:VisitResult,note='')=>{
  v.status=status;v.changed=now;v.reason=note;event(l,resultNames[status],note,{visitId:v.id,status});
 };
 const cancelFuture=(l:Lead)=>{for(const v of c.visits)if(v.leadId===l.id&&v.status==='planned')setVisit(l,v,'cancelled','Заявка завершена')};
 const missedDays=(l:Lead)=>new Set(c.events.filter(e=>e.leadId===l.id&&['Звонок','Сообщение','Личная встреча'].includes(e.label)&&e.note.split(' · ')[0]==='Нет ответа').map(e=>e.at.slice(0,10)).filter(d=>workElapsed(d+'T00:00',d+'T23:59',c.schedule)>0)).size;
 const setNext=(l:Lead,to:Stage,note?:string)=>{
  if(to==='lost'){
   must(reasons.includes(p.reason),'Выберите причину отказа');
   if(p.reason==='Нет ответа после попыток')must(missedDays(l)>=3,'Нужны три попытки в разные рабочие дни');
   if(p.reason==='Другое')must(text(p.note),'Укажите комментарий');
   l.lostReason=p.reason;l.lostFrom=l.stage;stage(l,to,[p.reason,text(p.note)].filter(Boolean).join(' · '));
   finishTasks(l);cancelFuture(l);return;
  }
  if(to==='wait'){
   must(l.groupId&&text(p.note)&&validStamp(p.due),'Укажите группу, причину и срок ожидания');
   stage(l,to,p.note);cancelFuture(l);finishTasks(l);task(l,'Проверить место в группе',p.due);return;
  }
  stage(l,to,note);task(l,text(p.next)||'Связаться с родителем',p.due||afterWorkdays(now,c.schedule));
 };
 if(op==='crm.settings'){
  must(admin,'Недостаточно прав для этого действия');
  const days=p.days,holidays=p.holidays??[];
  must(Array.isArray(days)&&days.length&&days.every(n=>Number.isInteger(n)&&n>=0&&n<=6)&&validTime(p.open)&&validTime(p.close)&&p.open<p.close,'Проверьте рабочий график');
  must(Number.isInteger(p.minutes)&&p.minutes>=1&&p.minutes<=1440&&Number.isInteger(p.followDays)&&p.followDays>=1&&p.followDays<=30&&Number.isInteger(p.waitDays)&&p.waitDays>=1&&p.waitDays<=180,'Проверьте сроки задач');
  must(Array.isArray(holidays)&&holidays.length<=366&&holidays.every(validDay),'Проверьте выходные даты');
  c.schedule={days:[...new Set<number>(days)],open:p.open,close:p.close,minutes:p.minutes,followDays:p.followDays,waitDays:p.waitDays,holidays:[...new Set<string>(holidays)]};return audit();
 }
 if(op==='crm.create'||op==='crm.edit'){
  const prior=op==='crm.edit'?c.leads.find(l=>l.id===p.leadId&&!l.mergedInto):undefined;
  if(op==='crm.edit')must(prior&&owns(viewer,prior)&&activeStage(prior.stage),'Заявка недоступна');
  if(!prior&&c.leads.some(l=>l.id===id))return s;
  const parent=text(p.parent),phone=normalizePhone(text(p.phone)),messenger=text(p.messenger),name=text(p.name),birth=text(p.birth),age=text(p.age,20),language=text(p.language,20);
  must(parent&&(phone||messenger),'Укажите родителя и способ связи');must(!phone||validPhone(phone),'Проверьте номер телефона');
  must(!birth||validDay(birth)&&birth<=day,'Проверьте дату рождения');
  const groupId=text(p.groupId),desired=text(p.desired),source=text(p.source)||'Не указан';
  must(!groupId||permittedGroup(s,groupId),'Выберите группу');must(!desired||validDay(desired),'Проверьте даты');
  must(sources.includes(source),'Выберите источник');const owner=admin?(p.owner||prior?.owner||me):me;
  must(owner===me||directory(s).some(person=>person.id===owner&&person.sales),'Выберите ответственного');
  if(prior&&prior.source!==source)must(admin&&text(p.reason),'Укажите причину изменения источника');
  if(!prior&&!p.separate)must(!c.leads.some(l=>!l.mergedInto&&activeStage(l.stage)&&sameContact(l,{phone,messenger})&&(!l.name||!name||fold(l.name)===fold(name))&&(l.owner===me||admin)),'Возможный дубль. Проверьте совпадения.');
  const data={parent,phone,messenger,name,birth,age,language,groupId,desired,source,owner};
  if(prior){
   const old=prior.source;Object.assign(prior,data);for(const t of c.tasks)if(t.leadId===prior.id&&!t.done)t.owner=owner;
   event(prior,'Карточка изменена',old!==source?old+' → '+source+' · '+p.reason:'');
  }else{
   const l:Lead={...data,id,stage:'fresh',created:now,changed:now,firstDue:workDue(now,c.schedule)};
   c.leads.push(l);event(l,'Новая заявка','',{to:'fresh'});task(l,'Первый ответ родителю',l.firstDue);
  }return audit();
 }
 const visit=p.visitId&&c.visits.find(v=>v.id===p.visitId);
 if(p.visitId)must(visit,'Заявка недоступна');
 const l=c.leads.find(x=>x.id===(visit?.leadId||p.leadId)&&!x.mergedInto);
 must(l,'Заявка недоступна');
 const financial=op==='crm.link'&&mayWrite(viewer,'finance')&&l.stage==='won';
 const host=Boolean(visit&&assignedVisit(viewer,visit)&&mayWrite(viewer,'crmVisits'));
 const ownerCanAct=owns(viewer,l)&&(['crm.enroll','crm.prepare'].includes(op)?mayWrite(viewer,'crmEnroll'):mayWrite(viewer,'crm'));
 must(admin||ownerCanAct||(op==='crm.result'&&(host||attendanceEdit))||financial,'Заявка недоступна');
 if(op==='crm.link'){
  must(financial,'Недостаточно прав для этого действия');
  const line=s.ledger.find(x=>x.id===p.paymentId&&x.childId===l.childId&&!x.void&&x.type==='payment'&&x.amount>0);
  must(line&&(!line.enrollmentId||line.enrollmentId===l.id),'Выберите свободную оплату этого ребёнка');
  if(!line.enrollmentId){line.enrollmentId=l.id;line.linkedAt=now;event(l,'Аванс привязан');}return audit();
 }
 if(op==='crm.merge'){
  must(admin&&activeStage(l.stage),'Объединять можно открытые заявки');
  const other=c.leads.find(a=>a.id===p.duplicateId&&a.id!==l.id&&!a.mergedInto&&a.stage!=='won');
  must(other&&sameContact(l,other),'Проверьте совпадение контактов');
  must(!l.childId||!other.childId||l.childId===other.childId,'Это разные дети');
  const dates=new Set(c.visits.filter(v=>v.leadId===l.id&&v.kind==='trial'&&['planned','came'].includes(v.status)).map(v=>v.date));
  for(const v of c.visits.filter(v=>v.leadId===other.id)){
   if(v.kind==='trial'&&dates.has(v.date)&&['planned','came'].includes(v.status)){
    if(v.status==='came')confirmOpen(v.date);
    const kept=c.visits.find(w=>w.leadId===l.id&&w.date===v.date&&w.kind==='trial'&&['planned','came'].includes(w.status))!;
    if(v.status==='came'&&kept.status==='planned'){setVisit(l,kept,'came');const m=s.attendance.find(a=>a.visitId===v.id);if(m){m.visitId=kept.id;m.groupId=kept.groupId;m.childId=marker(c,l)}}
    s.attendance=s.attendance.filter(a=>a.visitId!==v.id);
    setVisit(other,v,'cancelled','Объединение дублей');
   }
   v.leadId=l.id;
  }
  for(const m of s.attendance)if(m.childId===guestId(other.id))m.childId=marker(c,l);
  for(const t of c.tasks)if(t.leadId===other.id){t.leadId=l.id;t.owner=l.owner;if(!t.visitId||c.visits.find(v=>v.id===t.visitId)?.status!=='planned')t.done=true}
  for(const e of c.events)if(e.leadId===other.id){e.leadId=l.id;delete e.to;delete e.from}
  for(const key of ['name','phone','messenger','birth','age','groupId','language','desired'] as const)if(!l[key])l[key]=other[key];
  other.mergedInto=l.id;other.mergedAt=now;event(l,'Объединение дублей',other.parent);return audit();
 }
 if(op==='crm.reopen'){
  must(admin&&l.stage==='lost'&&text(p.note),'Укажите причину возврата');
  stage(l,l.firstContact?'contact':'fresh',p.note);delete l.lostReason;delete l.lostFrom;task(l,'Связаться с родителем',workDue(now,c.schedule));return audit();
 }
 if(op==='crm.result'){
  must(visit&&visit.leadId===l.id&&['came','missed','cancelled','planned'].includes(p.status),'Проверьте результат визита');
  must(visit.status!=='moved','Визит перенесён');const status=p.status as VisitResult;
  if(visit.status===status)return s;
  if(status==='came'||status==='missed')must(visit.date<=day,'Нельзя отмечать будущие даты');
  if(visit.kind==='trial'&&(status==='came'||visit.status==='came')){
   confirmOpen(visit.date);
   const childId=marker(c,l);
   if(status==='came'){
    must(!s.attendance.some(m=>m.childId===childId&&m.date===visit.date&&m.visitId!==visit.id&&m.status!=='Пробный день'),'За эту дату уже есть другая отметка');
    s.attendance=s.attendance.filter(m=>!(m.childId===childId&&m.date===visit.date));
    s.attendance.push({childId,groupId:visit.groupId,date:visit.date,status:'Пробный день',visitId:visit.id});
   }else s.attendance=s.attendance.filter(m=>m.visitId!==visit.id);
  }
  setVisit(l,visit,status,text(p.note));finishTasks(l,visit.id);
  if(activeStage(l.stage)){
   if(status==='came'){stage(l,'visited');task(l,'Узнать решение после визита',afterWorkdays(now,c.schedule))}
   else if(status==='planned'){stage(l,'booked');task(l,'Подтвердить визит',visit.date+'T'+visit.time,visit.id)}
   else {
    // nobody came: the deal waits in «Не пришёл» for a call and a new day; a cancelled visit goes back to «На связи»
    if(!c.visits.some(v=>v.leadId===l.id&&v.status==='planned')&&['booked','visited','noshow'].includes(l.stage))stage(l,status==='missed'?'noshow':'contact');
    task(l,status==='missed'?'Перезвонить: не пришли на визит':'Связаться с родителем',workDue(now,c.schedule));
   }
  }return audit();
 }
 if(op==='crm.enroll'&&l.stage==='won')return s;
 must(activeStage(l.stage),'Заявка уже завершена');
 if(op==='crm.prepare'){stage(l,'paper');task(l,'Проверить данные',afterWorkdays(now,c.schedule));return audit()}
 if(op==='crm.activity'){
  const kind=text(p.kind),note=text(p.note,1500);must(['Звонок','Сообщение','Заметка','Личная встреча'].includes(kind),'Выберите вид контакта');
  const result=text(p.result);must(['Связались','Нет ответа','Записано'].includes(result),'Выберите результат контакта');
  if(kind==='Заметка')must(note,'Укажите комментарий');
  event(l,kind,[result,note].filter(Boolean).join(' · '));
  if(kind!=='Заметка'&&result!=='Записано'){l.firstAttempt??=now;if(result==='Связались'){l.firstContact??=now;if(l.stage==='fresh'||l.stage==='recall')stage(l,'contact')}else if(result==='Нет ответа'&&l.stage==='fresh')stage(l,'recall')}
  const missed=result==='Нет ответа';
  const attempts=missedDays(l);
  task(l,text(p.next)||(missed?(attempts>=3?'Принять решение по заявке':'Повторить звонок'):'Связаться с родителем'),p.due||afterWorkdays(now,c.schedule));return audit();
 }
 if(op==='crm.task'){
  const t=p.taskId&&c.tasks.find(t=>t.id===p.taskId&&t.leadId===l.id);if(p.taskId)must(t,'Задача недоступна');
  if(t){t.done=true;event(l,'Задача выполнена',t.label)}
  task(l,text(p.next),p.due);return audit();
 }
 if(op==='crm.stage'||op==='crm.decision'){
  let to=p.stage as Stage;
  if(op==='crm.decision'){
   must(c.visits.some(v=>v.leadId===l.id&&v.status==='came'),'Сначала отметьте явку');
   must(['Готовы оформляться','Думают','Ждут места','Отказались'].includes(p.decision),'Выберите решение семьи');
   l.decision=p.decision;event(l,'Решение семьи',[p.decision,text(p.note)].filter(Boolean).join(' · '));
   to=({'Готовы оформляться':'paper','Думают':'visited','Ждут места':'wait','Отказались':'lost'} as const)[p.decision as 'Думают'];
   if(p.decision==='Думают')must(validStamp(p.due),'Укажите следующее действие и срок');
  }
  if(p.groupId){must(permittedGroup(s,p.groupId),'Выберите группу');l.groupId=p.groupId}
  must(stages.includes(to)&&['contact','visited','paper','wait','lost'].includes(to),'Переход недоступен');
  if(to==='contact')must(l.firstContact||l.stage==='wait','Сначала зафиксируйте контакт');
  if(to==='visited')must(c.visits.some(v=>v.leadId===l.id&&v.status==='came'),'Сначала отметьте явку');
  setNext(l,to,text(p.note));return audit();
 }
 if(op==='crm.book'){
  if(!l.firstContact){l.firstAttempt??=now;l.firstContact=now;event(l,'Связались');if(l.stage==='fresh'||l.stage==='recall')stage(l,'contact')}
  if(!l.name)l.name=text(p.name);if(!l.age&&!l.birth)l.age=text(p.age,20);if(!l.phone)l.phone=normalizePhone(text(p.phone));
  must(l.name&&(l.age||l.birth)&&validPhone(l.phone),'Для визита укажите имя, возраст и телефон');
  must(p.kind in visitKinds&&['tour','trial'].includes(p.kind)&&permittedGroup(s,p.groupId)&&validDay(p.date)&&validTime(p.time),'Укажите группу, дату и время визита');
  must(eligibleHost(s,p.host,p.groupId),'Выберите сотрудника для этой группы');
  if(visit)must(visit.status==='planned'&&text(p.reason),'Укажите причину переноса');
  if(p.kind==='trial')must(!c.visits.some(v=>v.id!==visit?.id&&v.leadId===l.id&&v.date===p.date&&v.kind==='trial'&&['planned','came'].includes(v.status)),'Пробный день на эту дату уже записан');
  if(visit){setVisit(l,visit,'moved',p.reason);finishTasks(l,visit.id)}
  const v:Visit={id,leadId:l.id,kind:p.kind,groupId:p.groupId,date:p.date,time:p.time,host:p.host,note:text(p.note,1000),created:now,changed:now,status:'planned',replaces:visit?.id};
  c.visits.push(v);l.groupId=p.groupId;event(l,visitKinds[v.kind],v.date+' '+v.time,{visitId:v.id,status:'planned'});
  for(const t of c.tasks)if(t.leadId===l.id&&!t.visitId)t.done=true;
  stage(l,'booked');task(l,'Подтвердить визит',v.date+'T'+v.time,v.id);return audit();
 }
 must(op==='crm.enroll'&&mayWrite(viewer,'crmEnroll'),'Переход недоступен');
 must(l.stage==='paper','Сначала начните оформление');
 const birth=text(p.birth),start=text(p.start),groupId=text(p.groupId),name=text(p.name),parent=text(p.parent),phone=normalizePhone(text(p.phone));
 must(name&&parent&&validPhone(phone)&&validDay(birth)&&birth<=day&&validDay(start),'Заполните данные для зачисления');
 const existing=p.childId&&s.children.find(x=>x.id===p.childId);
 if(p.childId)must(existing&&existing.status!=='Посещает'&&(normalizePhone(existing.phone??'')===phone||(fold(existing.name)===fold(name)&&existing.birth===birth)),'Проверьте карточку ребёнка');
 if(!existing)must(!s.children.some(x=>fold(x.name)===fold(name)&&x.birth===birth&&normalizePhone(x.phone??'')===phone),'У ребёнка уже есть карточка');
 const childId=existing?.id??'child:'+l.id;
 const firstStart=existing?[existing.priorStart,existing.start,start].filter(Boolean).sort()[0]:start;
 const row={allowed:'',allergy:'',note:'',...existing,...(firstStart<start?{priorStart:firstStart}:{}),id:childId,name,parent,phone,birth,start,groupId,plan:p.plan,fee:p.fee,discount:p.discount,status:'Посещает'};
 const checked=reduce(s,{id:id+'/child',type:'save',payload:{entity:'children',row}},actor);s.children=checked.children;
 for(const m of s.attendance.filter(m=>m.childId===guestId(l.id))){
  const collision=s.attendance.find(a=>a!==m&&a.childId===childId&&a.date===m.date);
  must(!collision||collision.status==='Пробный день','За эту дату уже есть другая отметка');
  if(collision)s.attendance=s.attendance.filter(x=>x!==collision);
  m.childId=childId;
 }
 Object.assign(l,{childId,name,parent,phone,birth,start,groupId,enrolledAt:now});stage(l,'won');cancelFuture(l);finishTasks(l);return audit();
}

export function applyLedgerLinks(s:State,action:Row,now=localNow()){
 const p=action.payload??{};
 if(action.type==='void'){const line=s.ledger.find(x=>x.id===p.id);if(line?.void&&!line.voidedAt)line.voidedAt=now;return}
 if(action.type!=='ledger'||!['payment','refund'].includes(p.type)||!s.crm)return;
 const line=s.ledger.find(x=>x.id===action.id);if(!line||line.enrollmentId)return;
 const choices=enrollmentOptions(s,p.childId),chosen=p.enrollmentId&&choices.find(l=>l.id===p.enrollmentId);
 if(p.enrollmentId)must(chosen,'Выберите зачисление этого ребёнка');
 const eligible=choices.filter(l=>(l.start??'')<=p.date);
 // Old payments predating a new admission remain available for explicit advance linking.
 const current=s.children.find(x=>x.id===p.childId);
 line.recordedAt=now;
 const matching=eligible.filter(l=>l.start===current?.start);
 if(!chosen&&matching.length>1)throw new Error('Выберите период зачисления');
 const match=chosen||matching[0];
 if(!match&&eligible.length>1)throw new Error('Выберите период зачисления');
 if(match){line.enrollmentId=match.id;line.linkedAt=now}
}
