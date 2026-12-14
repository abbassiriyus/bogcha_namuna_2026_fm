import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty,netCharges,today,type Row,type State} from './model.ts';
import {administrator,roleViewer,type Viewer} from './roles.ts';
import {applyAction,visibleState} from './role-state.ts';
import {getState,changeState,type NurseryStore} from './nursery-api.ts';
import {buildAttendanceRegister} from './attendance-register.ts';
import {blankCrm,defaultSchedule,firstPayment,guestId,localNow,ownerKey,paidDate,shiftDay,workDue} from './crm-data.ts';
import {mutateCrm} from './crm-actions.ts';
import {salesReport} from './crm-report.ts';
import {workbook} from './crm-excel.ts';

const admin=administrator(),day=today(),now=localNow(),month=day.slice(0,7);
const manager=roleViewer({id:'sales',name:'Приём',rights:{crm:'edit'}},'Manager','manager');
const teacher=roleViewer({id:'teacher',name:'Воспитатель',rights:{attendance:'edit',crmVisits:'edit',groups:'view'}},'Teacher','teacher',['one']);
const finance=roleViewer({id:'cash',name:'Кассир',rights:{finance:'edit'}},'Cash','cash');
function fixture(cap=30){
 let s=empty(),number=0;
 s.groups=[{id:'one',name:'One',capacity:cap},{id:'two',name:'Two',capacity:30}];
 s.staff=[{id:'manager',name:'Manager',status:'Работает'},{id:'teacher',name:'Teacher',status:'Работает'}];
 s.access={ownerId:'owner',roles:[{id:'sales',name:'Приём',rights:manager.rights},{id:'teacher',name:'Воспитатель',rights:teacher.rights}],members:[{roleId:'sales',staffId:'manager',email:'manager@example.invalid'},{roleId:'teacher',staffId:'teacher',email:'teacher@example.invalid',groupIds:['one']}]};
 const act=(type:string,p:Row,v:Viewer=admin)=>{const id='action-'+String(++number).padStart(5,'0');s=applyAction(s,v,{type,payload:p,id},v.name,'owner@example.invalid');return id};
 const lead=(name='Child',more:Row={})=>act('crm.create',{parent:'Parent',phone:'901234567',age:'4',name,source:'Instagram',groupId:'one',...more});
 const book=(leadId:string,more:Row={})=>act('crm.book',{leadId,kind:'trial',date:day,time:'10:00',host:'teacher',groupId:'one',...more});
 const enroll=(leadId:string,more:Row={})=>{if(s.crm!.leads.find(l=>l.id===leadId)?.stage!=='won')act('crm.prepare',{leadId});return act('crm.enroll',{leadId,parent:'Parent',phone:'901234567',name:s.crm!.leads.find(x=>x.id===leadId)!.name,birth:'2021-04-12',start:day,groupId:'one',plan:'За день',fee:10000,discount:0,...more})};
 const money=(childId:string,type:string,amount:number,extra:Row={})=>act('ledger',{childId,type,amount,date:day,note:'Test',method:'Click',category:'Обучение',...extra},finance);
 return {get s(){return s},set s(v){s=v},act,lead,book,enroll,money};
}
test('one child per lead, siblings, normalization, audited merge and source change',()=>{
 const f=fixture(),id=f.lead('Ali'),sibling=f.lead('Amira');assert.notEqual(id,sibling);assert.equal(f.s.crm!.leads[0].phone,'+998901234567');
 assert.throws(()=>f.lead('Ali'),/дубль/);const dup=f.lead('Ali',{separate:true});f.act('crm.activity',{leadId:dup,kind:'Сообщение',result:'Связались',note:'Test'});
 f.act('crm.merge',{leadId:id,duplicateId:dup});assert.equal(f.s.crm!.leads.find(l=>l.id===dup)?.mergedInto,id);
 assert(f.s.crm!.events.some(e=>e.leadId===id&&e.label==='Сообщение'));
 const m=f.lead('Managed',{owner:'manager'});assert.throws(()=>f.act('crm.edit',{...f.s.crm!.leads.find(l=>l.id===m),leadId:m,source:'Сайт'},manager),/причину/);
});
test('work calendar starts at opening, weekends and holidays roll over, no answer waits in «Перезвонить»',()=>{
 const schedule=defaultSchedule();assert.equal(workDue('2026-12-04T18:10',schedule),'2026-12-07T09:15');schedule.holidays=['2026-12-07'];assert.equal(workDue('2026-12-04T17:55',schedule),'2026-12-08T09:10');
 const f=fixture(),id=f.lead();f.s=mutateCrm(f.s,admin,{type:'crm.activity',id:'contact-no-answer',payload:{leadId:id,kind:'Звонок',result:'Нет ответа'}},'owner','2026-12-04T14:30');
 assert.equal(f.s.crm!.leads[0].stage,'recall');assert.equal(f.s.crm!.leads[0].firstContact,undefined);assert.equal(f.s.crm!.tasks.filter(t=>!t.done).length,1);assert.throws(()=>f.act('crm.stage',{leadId:id,stage:'lost',reason:'Нет ответа после попыток'}),/три попытки/);
});
test('a talk brings a deal on from «Перезвонить»; a visit nobody came to waits in «Не пришёл» until a new day is set',()=>{
 const f=fixture(),id=f.lead(),stage=()=>f.s.crm!.leads[0].stage;
 f.s=mutateCrm(f.s,admin,{type:'crm.activity',id:'recall-one',payload:{leadId:id,kind:'Звонок',result:'Нет ответа'}},'owner',now);assert.equal(stage(),'recall');
 f.s=mutateCrm(f.s,admin,{type:'crm.activity',id:'recall-two',payload:{leadId:id,kind:'Звонок',result:'Связались'}},'owner',now);assert.equal(stage(),'contact');
 const v=f.book(id);assert.equal(stage(),'booked');
 f.act('crm.result',{visitId:v,status:'missed'});assert.equal(stage(),'noshow');assert.ok(f.s.crm!.tasks.some(t=>!t.done&&t.label==='Перезвонить: не пришли на визит'));
 const again=f.book(id,{time:'15:00'});assert.equal(stage(),'booked');
 f.act('crm.result',{visitId:again,status:'cancelled'});assert.equal(stage(),'contact');
});
test('rescheduling, no-show and tours have no attendance or money, cancelled appointments keep history',()=>{
 const f=fixture(),id=f.lead(),a=f.book(id);const b=f.book(id,{visitId:a,reason:'Parent requested',time:'14:00'});
 assert.equal(f.s.crm!.visits[0].status,'moved');assert.deepEqual(f.s.crm!.tasks.filter(t=>!t.done).map(t=>t.visitId),[b]);
 f.act('crm.result',{visitId:b,status:'missed'},teacher);const tour=f.book(id,{kind:'tour'});f.act('crm.result',{visitId:tour,status:'came'});
 assert.equal(f.s.crm!.leads[0].stage,'visited');assert.equal(f.s.attendance.length,0);assert.equal(f.s.ledger.length,0);
 const tomorrow=f.book(id,{date:shiftDay(day,1)});assert.throws(()=>f.act('crm.result',{visitId:tomorrow,status:'came'}),/будущие/);
});
test('one free guest mark from the calendar and register, both tariffs, same and different group',()=>{
 for(const plan of ['За день','Месячный']){
  const f=fixture(),id=f.lead(),v=f.book(id);
  let sheet=buildAttendanceRegister(f.s,month,'one',day);assert.equal(sheet.rows.length,1);assert.equal(sheet.totals.present,0);
  const guest=sheet.rows[0].child.id;f.act('attendance',{date:day,children:[guest],status:'Пробный день'},teacher);
  assert.equal(f.s.crm!.visits[0].status,'came');f.act('crm.result',{visitId:v,status:'came'},teacher);
  assert.equal(f.s.attendance.length,1);assert.equal(f.s.children.length,0);assert.equal(f.s.ledger.length,0);
  f.act('attendance',{date:day,children:[guest],status:'Не отмечен'},teacher);assert.equal(f.s.crm!.visits[0].status,'planned');assert.equal(f.s.attendance.length,0);
  f.act('crm.result',{visitId:v,status:'came'},teacher);f.enroll(id,{groupId:'two',plan});f.enroll(id,{groupId:'two',plan});
  assert.equal(f.s.children.length,1);assert.equal(f.s.attendance[0].childId,f.s.children[0].id);assert.equal(f.s.attendance[0].groupId,'one');
  sheet=buildAttendanceRegister(f.s,month,'one',day);assert.equal(sheet.totals.trial,1);assert.equal(buildAttendanceRegister(f.s,month,'two',day).totals.trial,0);
  f.act('accrue',{month});assert.equal(netCharges(f.s.ledger),0);assert.equal(firstPayment(f.s,id),undefined);
 }
});
test('closed trial month stays closed and a linked mark does not generate retrospective cash',()=>{
 const f=fixture(),id=f.lead(),v=f.book(id);f.act('crm.result',{visitId:v,status:'came'});f.act('close',{month});
 assert.throws(()=>f.act('crm.result',{visitId:v,status:'planned'},teacher),/Месяц закрыт/);
 f.enroll(id);assert.equal(f.s.attendance[0].date,day);assert.equal(f.s.ledger.length,0);
});
test('partial cash payments, void, refund, and an explicitly linked advance are distinct',()=>{
 const f=fixture(),id=f.lead();f.enroll(id);const child=f.s.children[0].id;
 f.money(child,'charge',400);assert.equal(paidDate(f.s,id),'');const one=f.money(child,'payment',100),two=f.money(child,'payment',25);
 assert.equal(firstPayment(f.s,id)?.id,one);f.act('void',{id:one,reason:'Test'},finance);assert.equal(firstPayment(f.s,id)?.id,two);
 f.money(child,'refund',10);assert.equal(firstPayment(f.s,id)?.id,two);f.act('void',{id:two,reason:'Test'},finance);assert.equal(paidDate(f.s,id),'');
 const advance=f.money(child,'payment',90,{date:shiftDay(day,-1)});assert(!f.s.ledger.find(x=>x.id===advance)?.enrollmentId);
 const size=f.s.ledger.length;f.act('crm.link',{leadId:id,paymentId:advance},finance);f.act('crm.link',{leadId:id,paymentId:advance},finance);
 assert.equal(f.s.ledger.length,size);assert.equal(firstPayment(f.s,id)?.id,advance);
});
test('readmission reuses the child, keeps prior receipts and daily charges, protects last seat',()=>{
 const f=fixture(1),id=f.lead();f.enroll(id,{start:shiftDay(day,-2)});const child=f.s.children[0];
 f.act('attendance',{date:shiftDay(day,-1),children:[child.id],status:'Присутствует'});const paid=f.money(child.id,'payment',10);
 const second=f.lead('Another');assert.throws(()=>f.enroll(second),/свободных мест/);assert.equal(f.s.crm!.leads.find(l=>l.id===second)?.stage,'paper');
 f.act('save',{entity:'children',row:{...child,status:'Выбыл'}});const re=f.lead();f.enroll(re,{childId:child.id});
 assert.equal(f.s.children.length,1);assert.equal(firstPayment(f.s,re),undefined);assert.throws(()=>f.act('crm.link',{leadId:re,paymentId:paid},finance),/свободную оплату/);
 f.act('attendance',{date:day,children:[child.id],status:'Присутствует'});
 assert.equal(netCharges(f.s.ledger),20000);
});
test('staff access is filtered on read, write and attendance. Existing roles do not gain sales access',()=>{
 const f=fixture(),owned=f.lead('Assigned',{owner:'manager'}),foreign=f.lead('Private'),ownVisit=f.book(owned),foreignVisit=f.book(foreign,{groupId:'two',host:ownerKey});
 const m=visibleState(f.s,manager);assert.deepEqual(m.crm!.leads.map(x=>x.id),[owned]);assert.equal(m.ledger.length,0);assert.throws(()=>f.act('crm.activity',{leadId:foreign,kind:'Сообщение',result:'Связались'},manager),/недоступна/);
 const t=visibleState(f.s,teacher);assert.deepEqual(t.crm!.visits.map(v=>v.id),[ownVisit]);assert.deepEqual(t.groups.map(g=>g.id),['one']);assert.equal(t.crm!.leads[0].source,'');assert.equal(t.crm!.tasks.length,0);
 assert.throws(()=>f.act('crm.result',{visitId:foreignVisit,status:'came'},teacher),/недоступна/);assert.throws(()=>f.act('attendance',{date:day,children:[guestId(foreign)+'/two'],status:'Пробный день'},teacher),/прав/);
 assert.throws(()=>f.act('crm.enroll',{leadId:owned},manager),/прав/);assert.throws(()=>f.act('role.save',{name:'New',rights:{}},teacher),/прав/);
 assert.equal(visibleState(f.s,finance).crm!.events.length,0);
});
test('reports deduplicate stages, use actual trial outcomes and distinguish three conversion rates',()=>{
 const f=fixture();for(let i=0;i<20;i++){
  const id=f.lead('Sample '+i);
  if(i<8){const v=f.book(id);f.act('crm.result',{visitId:v,status:i<6?'came':'missed'})}
  if(i<4){f.enroll(id);if(i<3)f.money(f.s.crm!.leads.find(l=>l.id===id)!.childId!,'payment',100)}
 }
 const r=salesReport(f.s,{start:day,end:day,cutoff:day,nowLimit:now,owner:'',group:'',source:''},true);
 assert.deepEqual(r.metrics.slice(0,6).map(m=>m.value),[20,4,3,20,75,75]);assert.equal(r.metrics.at(-1)?.value,300);
 assert.equal(r.transition('fresh','won').value,20);
 const future=f.book(f.s.crm!.leads[19].id,{date:shiftDay(day,1)});assert(future);assert.equal(r.metrics[5].ids.length,6);
});
test('two concurrent API writes cannot fill the last seat twice',async()=>{
 const f=fixture(1),one=f.lead('First'),two=f.lead('Second'),origin='https://example.invalid';f.act('crm.prepare',{leadId:one});f.act('crm.prepare',{leadId:two});let state=f.s,version=2;
 const store:NurseryStore={read:async()=>({state:structuredClone(state),exists:true,version}),replace:async(base,current)=>{if(base.version!==version)return false;state=current;version++;return true}};
 const headers={origin,'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.invalid'};
 const send=(leadId:string,name:string)=>changeState(new Request(origin,{method:'POST',headers,body:JSON.stringify({version:2,action:{type:'crm.enroll',id:'admission-'+leadId,payload:{leadId,name,parent:'Adult',phone:'901234567',birth:'2021-01-01',groupId:'one',start:day,plan:'За день',fee:100,discount:0}}})}),store,'owner@example.invalid');
 const results=await Promise.all([send(one,'First'),send(two,'Second')]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(state.children.length,1);
 const response=await getState(new Request(origin,{headers}),store,'owner@example.invalid');assert.equal(response.status,200);
});
test('Excel export is an OOXML ZIP and keeps user text outside formulas',async()=>{
 const book=workbook([{name:'Воронка',rows:[['Имя','Сумма'],['=NAME()',100]]}]);
 const b=Buffer.from(await book.arrayBuffer());assert.equal(b.readUInt32LE(),0x04034b50);assert(b.includes('xl/worksheets/sheet1.xml'));assert(b.includes('<t xml:space="preserve">=NAME()</t>'));assert(!b.includes('<f>'));
});
