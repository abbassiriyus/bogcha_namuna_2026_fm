import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-ignore The Node test runner imports the TypeScript source directly.
import { balance, empty, isAttendanceEntry, isPresent, isVisitEntry, netCharges, reduce, visitTerms, type Row } from './model.ts';

const month = '2025-03', first = month + '-03', second = month + '-04', third = month + '-05';
function fixture() {
 let state = empty();
 let sequence = 0;
 const apply = (type: string, payload: Row) => {
  const action = {id: 'test-action-' + ++sequence, type, payload};
  state = reduce(state, action, 'test');
  return action;
 };
 apply('save', {entity: 'groups', row: {id:'g', name:'Test', capacity:10}});
 const add = (id: string, plan = 'За день', fee = 120000, discount = 20000) =>
  apply('save', {entity:'children', row:{id, name:id, birth:'2021-01-01', start:month+'-01', groupId:'g', status:'Посещает', plan, fee, discount}});
 const mark = (day: string, status: string, ...children: string[]) => apply('attendance', {date:day, status, children});
 const entry = (childId: string, type: string, sum: number) => apply('ledger', {childId, type, amount:sum, date:first, method:'Наличные', category:'Обучение', note:'Test'});
 return {get s(){return state}, apply, add, mark, entry};
}

test('a visit, payment and absence immediately update accrued fees, cash and debt independently', () => {
 const f=fixture(); f.add('daily');
 f.mark(first,'Присутствует','daily');
 assert.equal(balance(f.s,'daily'),100000);
 f.mark(second,'Присутствует','daily');
 f.entry('daily','payment',150000);
 assert.equal(balance(f.s,'daily'),50000);
 const receipt = structuredClone(f.s.ledger.find(l=>l.type==='payment'));
 f.mark(second,'Болезнь','daily');
 assert.equal(netCharges(f.s.ledger),100000);
 assert.equal(balance(f.s,'daily'),-50000);
 f.mark(second,'Не отмечен','daily');
 f.apply('accrue',{month});
 assert.equal(f.s.ledger.length,4);
 f.mark(second,'Присутствует','daily');
 const count = f.s.ledger.length;
 const last = f.mark(second,'Присутствует','daily','daily');
 assert.equal(reduce(f.s,last,'retry').ledger.length,count);
 f.apply('accrue',{month});
 assert.equal(f.s.ledger.length,count);
 assert.equal(balance(f.s,'daily'),50000);
 assert.deepEqual(f.s.ledger.filter(l=>l.type==='payment'),[receipt]);
 const dayCharge = f.s.ledger.find(isVisitEntry)!;
 assert.throws(()=>f.apply('void',{id:dayCharge.id,reason:'test'}),/посещаемости/);
 f.entry('daily','credit',10000);
 f.entry('daily','charge',25000);
 f.mark(first,'По заявлению','daily');
 assert.equal(balance(f.s,'daily'),-35000);
 assert.equal(netCharges(f.s.ledger),115000);
});

test('bulk attendance applies each plan once, respects enrollment, and honours the monthly cancellation',()=>{
 const f=fixture(); f.add('monthly','Месячный',2200000,200000); f.add('daily'); f.add('free','За день',50000,50000);
 f.mark(first,'Болезнь','monthly','daily','free');
 assert.equal(f.s.ledger.length,0);
 f.mark(first,'Присутствует','monthly','daily','free');
 f.mark(second,'Присутствует','monthly','daily','free');
 f.mark(first,'Не отмечен','monthly','daily','free');
 f.mark(second,'Нет причины','monthly','daily','free');
 assert.equal(balance(f.s,'monthly'),2000000);
 assert.equal(balance(f.s,'daily'),0);
 assert.equal(balance(f.s,'free'),0);
 const monthly=f.s.ledger.find(l=>l.childId==='monthly')!;
 f.apply('void',{id:monthly.id,reason:'Test waiver'});
 f.mark(third,'Присутствует','monthly');
 f.apply('accrue',{month});
 assert.equal(balance(f.s,'monthly'),0);
 assert.equal(f.s.ledger.filter(l=>l.childId==='monthly').length,1);
 assert.throws(()=>f.mark('2025-02-28','Присутствует','daily'),/поступления/);
 f.apply('close',{month});
 assert.throws(()=>f.mark(first,'Присутствует','daily'),/закрыт/);
 assert.throws(()=>f.apply('accrue',{month}),/закрыт/);
});

test('each charged day keeps its original rate; a change of plan takes effect in the next period',()=>{
 const f=fixture(); f.add('c'); f.mark(first,'Присутствует','c');
 const edit=(fields:Row)=>f.apply('save',{entity:'children',row:{...f.s.children[0],...fields}});
 edit({fee:150000});
 f.mark(second,'Присутствует','c');
 assert.equal(balance(f.s,'c'),230000);
 f.mark(first,'Не отмечен','c');
 f.mark(first,'Присутствует','c');
 assert.equal(balance(f.s,'c'),230000);
 edit({plan:'Месячный',fee:2500000,discount:0});
 f.mark(third,'Присутствует','c');
 assert.equal(balance(f.s,'c'),360000);
 assert.deepEqual(visitTerms(f.s,f.s.children[0],first),{plan:'За день',rate:100000});
 f.mark('2025-04-01','Присутствует','c');
 assert.equal(balance(f.s,'c'),2860000);
 assert.equal(visitTerms(f.s,f.s.children[0],'2025-04-01').plan,'Месячный');
});

test('open-month reconciliation fixes old aggregate invoices and unbilled visits without duplicating receipts',()=>{
 const f=fixture();
 f.add('old'); f.add('unbilled'); f.add('waived'); f.add('fixed','Месячный',2500000,0);
 for (const id of ['old','unbilled','waived']) f.s.attendance.push({childId:id,date:first,status:'Присутствует'});
 const legacy=(id:string,voided=false)=>({id:'old-invoice:'+id,childId:id,key:month+':'+id,type:'charge',date:month+'-01',amount:90000,note:'Посещения: 1 дн.',void:voided});
 f.s.ledger.push(legacy('old'),legacy('waived',true));
 f.s.audit.unshift({id:'old-invoice',type:'accrue',detail:JSON.stringify({month})});
 f.s.audit.push({id:'old-mark',type:'attendance',detail:JSON.stringify({date:first,children:['old','waived'],status:'Присутствует'})});
 f.s.attendance.push({childId:'old',date:second,status:'Присутствует'},{childId:'waived',date:second,status:'Присутствует'});
 f.entry('old','payment',50000);
 f.s.children.find(c=>c.id==='unbilled')!.status='Выбыл';
 f.apply('accrue',{month});
 assert.equal(balance(f.s,'old'),140000);
 assert.equal(balance(f.s,'waived'),100000);
 assert.equal(balance(f.s,'unbilled'),100000);
 assert.equal(balance(f.s,'fixed'),2500000);
 const once=f.s.ledger.length; f.apply('accrue',{month}); assert.equal(f.s.ledger.length,once);
 f.mark(first,'Болезнь','old','waived');
 assert.equal(balance(f.s,'old'),50000);
 assert.equal(balance(f.s,'waived'),100000);
 f.mark(second,'Не отмечен','old');
 assert.equal(balance(f.s,'old'),-50000);
 assert.equal(f.s.ledger.filter(x=>x.type==='payment').length,1);
});

test('trial days count as visits, stay free on both tariffs, and survive bulk marking',()=>{
 const f=fixture(); f.add('daily'); f.add('monthly','Месячный',2000000,0);
 f.mark(first,'Пробный день','daily','monthly');
 f.mark(second,'Пробный день','daily','monthly');
 f.mark(third,'Болезнь','daily','monthly');
 f.apply('accrue',{month}); f.apply('accrue',{month});
 f.apply('attendance',{date:first,status:'Присутствует',children:['daily','monthly'],keepTrialDays:true});
 assert.equal(f.s.attendance.filter(a=>a.date===first && isPresent(a.status)).length,2);
 assert.equal(f.s.attendance.filter(a=>a.status==='Пробный день').length,4);
 assert.equal(f.s.ledger.length,0);
 f.apply('close',{month});
 assert.throws(()=>f.mark(first,'Пробный день','daily'),/закрыт/);
 assert.throws(()=>f.mark('9999-12-31','Пробный день','daily'),/будущие/);
});

test('changing a paid visit into a trial preserves cash and the original rate of other visits',()=>{
 const f=fixture(); f.add('daily'); f.mark(first,'Присутствует','daily');
 f.entry('daily','payment',60000);
 f.mark(first,'Пробный день','daily');
 assert.equal(balance(f.s,'daily'),-60000);
 assert.equal(netCharges(f.s.ledger),0);
 const receipt=structuredClone(f.s.ledger.find(line=>line.type==='payment'));
 f.apply('save',{entity:'children',row:{...f.s.children[0],fee:150000}});
 f.mark(second,'Присутствует','daily');
 assert.equal(netCharges(f.s.ledger),130000);
 f.mark(first,'Присутствует','daily');
 assert.equal(netCharges(f.s.ledger),230000);
 f.mark(second,'Пробный день','daily');
 assert.equal(balance(f.s,'daily'),40000);
 const once=f.s.ledger.length;
 f.mark(second,'Пробный день','daily'); f.apply('accrue',{month});
 assert.equal(f.s.ledger.length,once);
 assert.deepEqual(f.s.ledger.filter(line=>line.type==='payment'),[receipt]);
});

test('trial-only months waive the fixed invoice and resume its original amount once',()=>{
 const f=fixture(); f.add('child','Месячный',2200000,200000);
 f.apply('accrue',{month});
 f.entry('child','payment',60000); f.entry('child','charge',15000);
 const fixed=f.s.ledger[0], manual=structuredClone(f.s.ledger.filter(line=>!line.key));
 f.mark(first,'Пробный день','child'); f.mark(second,'Пробный день','child');
 f.apply('accrue',{month}); f.mark(third,'Болезнь','child');
 assert.equal(balance(f.s,'child'),-45000);
 assert.equal(f.s.ledger.filter(line=>line.trialAdjustment).length,1);
 f.apply('save',{entity:'children',row:{...f.s.children[0],fee:2500000}});
 f.mark(second,'Присутствует','child'); f.mark(third,'Присутствует','child');
 assert.equal(balance(f.s,'child'),1955000);
 assert.equal(f.s.ledger.filter(line=>line.trialAdjustment).length,2);
 f.mark(second,'Пробный день','child');
 assert.equal(balance(f.s,'child'),1955000);
 f.mark(third,'Пробный день','child'); f.apply('accrue',{month});
 assert.equal(balance(f.s,'child'),-45000);
 f.mark(first,'Не отмечен','child'); f.mark(second,'Не отмечен','child'); f.mark(third,'Не отмечен','child');
 assert.equal(balance(f.s,'child'),-45000);
 f.mark(first,'Присутствует','child'); f.apply('accrue',{month});
 assert.equal(balance(f.s,'child'),1955000);
 const adjustment=f.s.ledger.find(line=>line.trialAdjustment)!;
 assert.ok(isAttendanceEntry(adjustment));
 assert.throws(()=>f.apply('void',{id:adjustment.id,reason:'Test'}),/посещаемости/);
 f.apply('void',{id:fixed.id,reason:'Waiver'});
 f.mark(first,'Пробный день','child'); f.mark(first,'Присутствует','child'); f.apply('accrue',{month});
 assert.equal(balance(f.s,'child'),-45000);
 assert.deepEqual(f.s.ledger.filter(line=>!line.key),manual);
});

test('legacy monthly lines are reconciled for trials without changing another month',()=>{
 const f=fixture(); f.add('child','Месячный',2500000,0);
 f.s.ledger.push({id:'old-fixed',key:month+':child',childId:'child',type:'charge',date:first,amount:1800000,note:'Плата за месяц',void:false});
 f.mark('2025-04-01','Присутствует','child');
 f.mark(first,'Пробный день','child'); f.apply('accrue',{month});
 assert.equal(balance(f.s,'child'),2500000);
 f.mark(second,'Присутствует','child'); f.apply('accrue',{month});
 assert.equal(balance(f.s,'child'),4300000);
 assert.equal(visitTerms(f.s,f.s.children[0],first).rate,1800000);
});
