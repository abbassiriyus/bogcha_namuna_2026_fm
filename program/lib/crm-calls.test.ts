import test from 'node:test';
import assert from 'node:assert/strict';
import {empty,type State} from './model.ts';
import {blankCrm,nextTask} from './crm-data.ts';
import {applyCall,applyReview,callLength,gardenFacts} from './crm-calls.ts';

const now='2026-12-15T10:00';
const base=():State=>{const s=empty();s.crm=blankCrm();s.groups=[{id:'g1',name:'Солнышки',age:'3–4 года',capacity:10}];return s;};
const call=(over:object={})=>({id:'onpbx:abc-123',at:'2026-12-15T09:58',dir:'in' as const,phone:'+998901112233',talk:95,status:'answered' as const,...over});

test('an unknown number that calls in becomes a new lead with the call in its history',()=>{
 const {state,link}=applyCall(base(),call(),now),c=state.crm!;
 assert.equal(link.created,true);assert.equal(c.leads.length,1);
 const l=c.leads[0];
 assert.equal(l.source,'Звонок');assert.equal(l.phone,'+998901112233');assert.equal(l.owner,'@owner');
 assert.equal(l.stage,'contact');assert.equal(l.firstContact,'2026-12-15T09:58');
 const line=c.events.find(e=>e.callId==='onpbx:abc-123')!;
 assert.equal(line.label,'Звонок');assert.equal(line.note,'Связались · Входящий звонок · 1 мин 35 с');
 assert.equal(nextTask(c,l.id)!.label,'Записать итог звонка');
});
test('the same call told twice changes nothing',()=>{
 const first=applyCall(base(),call(),now),again=applyCall(first.state,call(),now);
 assert.equal(again.state,first.state);assert.equal(again.link.lead,first.link.lead);
});
test('a missed call from a new number: a lead and the task to call back',()=>{
 const {state}=applyCall(base(),call({status:'missed',talk:0}),now),c=state.crm!;
 assert.equal(c.leads[0].stage,'fresh');assert.equal(c.leads[0].firstContact,undefined);
 assert.equal(nextTask(c,c.leads[0].id)!.label,'Перезвонить: пропущенный звонок');
 assert.ok(c.events.some(e=>e.label==='Пропущенный звонок'));
});
test('a number written differently is the same lead, and a task written by hand stays',()=>{
 const s=base(),c=s.crm!;
 c.leads.push({id:'lead-1',stage:'contact',parent:'Нодира',phone:'+998 90 111-22-33',messenger:'',name:'',birth:'',age:'',language:'',groupId:'',desired:'',source:'Instagram',owner:'@owner',created:'2026-12-10T10:00',changed:'2026-12-10T10:00',firstDue:'2026-12-10T10:15',firstContact:'2026-12-10T10:05'});
 c.tasks.push({id:'t1',leadId:'lead-1',owner:'@owner',label:'Узнать решение мужа',due:'2026-12-16T12:00',done:false});
 const {state,link}=applyCall(s,call({phone:'901112233'}),now);
 assert.equal(link.lead,'lead-1');assert.equal(link.created,undefined);assert.equal(state.crm!.leads.length,1);
 assert.equal(nextTask(state.crm!,'lead-1')!.label,'Узнать решение мужа');
});
test('a parent of an attending child gets no lead; an outgoing call to an unknown number neither',()=>{
 const s=base();s.children.push({id:'c1',name:'Амина',phone:'+998901112233',status:'Посещает',groupId:'g1'});
 const known=applyCall(s,call(),now);
 assert.equal(known.state,s);assert.deepEqual(known.link,{child:'c1'});
 const out=applyCall(base(),call({dir:'out'}),now);
 assert.deepEqual(out.link,{});assert.equal(out.state.crm!.leads.length,0);
});
test('a closed family that calls again comes back into work',()=>{
 const s=base(),c=s.crm!;
 c.leads.push({id:'lead-2',stage:'lost',lostReason:'Цена',lostFrom:'contact',parent:'Фаррух',phone:'+998901112233',messenger:'',name:'',birth:'',age:'',language:'',groupId:'',desired:'',source:'Сайт',owner:'@owner',created:'2026-11-01T10:00',changed:'2026-11-05T10:00',firstDue:'2026-11-01T10:15',firstContact:'2026-11-01T10:05'});
 const {state,link}=applyCall(s,call(),now),l=state.crm!.leads[0];
 assert.equal(link.reopened,true);assert.equal(l.stage,'contact');assert.equal(l.lostReason,undefined);
});
test('outgoing calls without an answer count as attempts; the third day asks for a decision',()=>{
 let s=base();
 s=applyCall(s,call({status:'missed',talk:0}),'2026-12-15T10:00').state;
 const id=s.crm!.leads[0].id;
 for(const [n,day] of [['1','2026-12-15'],['2','2026-12-16'],['3','2026-12-17']])s=applyCall(s,call({id:'onpbx:out-'+n,dir:'out',status:'missed',talk:0,at:day+'T11:00'}),day+'T11:01').state;
 assert.equal(s.crm!.leads[0].firstAttempt,'2026-12-15T11:00');
 assert.equal(nextTask(s.crm!,id)!.label,'Принять решение по заявке');
});
test('the AI review: summary and grade on the call line, names and the next step in the card',()=>{
 const linked=applyCall(base(),call(),now).state;
 const s=applyReview(linked,'onpbx:abc-123',{summary:'Мама спросила цену · обещали перезвонить',score:72.4,parent:'Нодира',child:'Амина',age:'3 года',followup:{who:'op',date:'2026-12-16',time:'11:00',note:'сообщить о месте'}},true,now),c=s.crm!,l=c.leads[0];
 const line=c.events.find(e=>e.callId==='onpbx:abc-123')!;
 assert.equal(line.score,72);assert.ok(line.note.endsWith('Мама спросила цену — обещали перезвонить'));
 assert.equal(l.parent,'Нодира');assert.equal(l.name,'Амина');assert.equal(l.age,'3 года');
 const t=nextTask(c,l.id)!;assert.equal(t.label,'Перезвонить: сообщить о месте');assert.equal(t.due,'2026-12-16T11:00');
 assert.equal(applyReview(s,'onpbx:abc-123',{summary:'ещё раз'},true,now),s);
});
test('a visit agreed on the telephone becomes the task to book it; without `fill` the card is not touched',()=>{
 const linked=applyCall(base(),call(),now).state;
 const s=applyReview(linked,'onpbx:abc-123',{summary:'Придут на экскурсию',visit:{date:'2026-12-17',time:'10:00'}},true,now);
 assert.equal(nextTask(s.crm!,s.crm!.leads[0].id)!.label,'Записать на визит: 17.12.2026 10:00 (договорились по телефону)');
 const quiet=applyReview(linked,'onpbx:abc-123',{summary:'Придут',parent:'Нодира',visit:{date:'2026-12-17',time:''}},false,now);
 assert.equal(quiet.crm!.leads[0].parent,'+998901112233');assert.equal(nextTask(quiet.crm!,quiet.crm!.leads[0].id)!.label,'Записать итог звонка');
});
test('small things',()=>{
 assert.equal(callLength(45),'45 с');assert.equal(callLength(120),'2 мин');
 const s=base();s.children.push({id:'c1',name:'А',status:'Посещает',groupId:'g1',plan:'Месячный',fee:2500000});
 assert.match(gardenFacts(s).text,/Солнышки \(3–4 года\): мест 10, свободно 9/);
});
test('a missed call told late does not undo what a later talk set',()=>{
 let s=applyCall(base(),call({id:'onpbx:talk-1',at:'2026-12-15T09:58'}),now).state;
 s=applyReview(s,'onpbx:talk-1',{summary:'Kelishildi',score:80,visit:{date:'2026-12-16',time:'10:00'}},true,now);
 const l=s.crm!.leads[0];
 assert.match(nextTask(s.crm!,l.id)!.label,/^Записать на визит: 16\.12\.2026 10:00/);
 // the station gives yesterday's missed call only now
 const late=applyCall(s,call({id:'onpbx:missed-0',at:'2026-12-14T18:40',status:'missed',talk:0}),now).state,line=late.crm!.events.find(e=>e.callId==='onpbx:missed-0')!;
 assert.equal(line.label,'Пропущенный звонок');assert.equal(line.note,'14.12 18:40');
 assert.match(nextTask(late.crm!,l.id)!.label,/^Записать на визит/,'the visit stays the next step');
 // a fresh missed call does ask to call back
 const fresh=applyCall(s,call({id:'onpbx:missed-1',at:'2026-12-15T10:00',status:'missed',talk:0}),now).state;
 assert.equal(nextTask(fresh.crm!,l.id)!.label,'Перезвонить: пропущенный звонок');
 assert.equal(fresh.crm!.events.find(e=>e.callId==='onpbx:missed-1')!.note,'');
});
test('our call nobody answered puts a new deal into «Перезвонить»; the talk that follows brings it on',()=>{
 const missed=applyCall(base(),call({id:'onpbx:m1',status:'missed',talk:0}),now),id=missed.state.crm!.leads[0].id;
 assert.equal(missed.state.crm!.leads[0].stage,'fresh');
 const tried=applyCall(missed.state,call({id:'onpbx:o1',dir:'out',status:'noanswer',talk:0,at:'2026-12-15T10:05'}),'2026-12-15T10:06');
 assert.equal(tried.state.crm!.leads.find(l=>l.id===id)!.stage,'recall');
 const talked=applyCall(tried.state,call({id:'onpbx:o2',dir:'out',at:'2026-12-15T11:00'}),'2026-12-15T11:02');
 assert.equal(talked.state.crm!.leads.find(l=>l.id===id)!.stage,'contact');
});
