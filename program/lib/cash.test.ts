import assert from 'node:assert/strict';
import {test} from 'node:test';
import {balance,empty,reduce,type Row,type State} from './model.ts';
import {roleViewer} from './roles.ts';
import {AccessDenied,applyAction,visibleState} from './role-state.ts';

let n=0;
const run=(s:State,type:string,payload:Row)=>reduce(s,{id:'cash-test-'+ ++n,type,payload},'admin@x');
function nursery(){
  let s=empty();
  s.groups.push({id:'g',name:'G',capacity:20});
  s=run(s,'save',{entity:'children',row:{id:'k',name:'Bola',birth:'2023-01-01',start:'2026-11-01',groupId:'g',status:'Посещает',plan:'Месячный',fee:1000000,discount:0,parent:'Ona',phone:'1'}});
  s=run(s,'save',{entity:'staff',row:{id:'sh',name:'Shaxlo opa',role:'Бухгалтер',salary:3000000,status:'Работает'}});
  s.access={roles:[{id:'kassa',name:'Kassir',rights:{cash:'edit'}}],members:[{staffId:'sh',email:'shaxlo@x',roleId:'kassa'}]};
  s=run(s,'ledger',{type:'charge',childId:'k',amount:1000000,date:'2026-12-01',method:'',category:'Обучение',note:'Плата'});
  s=run(s,'ledger',{type:'expense',amount:50000,date:'2026-12-01',method:'Наличные',category:'Прочее',note:'Ruchka'});
  return s;
}
const cashier=roleViewer({id:'kassa',name:'Kassir',rights:{cash:'edit'}},'Shaxlo opa','sh');
const pay=(id:string,amount:number)=>({id,type:'ledger',payload:{type:'payment',childId:'k',amount,date:'2026-12-10',method:'Наличные',category:'Обучение',note:''}});

test('the cashier takes a payment, and the line keeps who took it',()=>{
  let s=nursery();
  s=applyAction(s,cashier,pay('cash-pay-1',400000),'shaxlo@x','admin@x');
  const line=s.ledger.find(l=>l.type==='payment')!;
  assert.equal(line.by,'shaxlo@x');
  assert.equal(balance(s,'k'),600000);
  // but no refunds, charges, expenses or salaries
  for(const type of ['refund','charge','credit','expense'])
    assert.throws(()=>applyAction(s,cashier,{id:'cash-no-'+type,type:'ledger',payload:{type,childId:'k',amount:1,date:'2026-12-10',method:'Наличные',category:'Обучение',note:'x'}},'shaxlo@x','admin@x'),AccessDenied);
});

test('the cashier sees the children\'s accounts with who took each line, not expenses',()=>{
  let s=nursery();
  s=applyAction(s,cashier,pay('cash-pay-2',400000),'shaxlo@x','admin@x');
  const seen=visibleState(s,cashier);
  assert.deepEqual(seen.ledger.map(l=>l.type).sort(),['charge','payment']);
  assert.equal(seen.ledger.find(l=>l.type==='charge')!.by,'admin@x');
  assert.equal(seen.takerNames!['shaxlo@x'],'Shaxlo opa');
  assert.equal(seen.children[0].parent,'Ona');
  assert.equal(seen.staff.length,0);
});

test('one payment in parts: half cash, half card; cancelled whole; parts must add up',()=>{
  let s=nursery();
  const parts=[{method:'Наличные',amount:300000},{method:'Карта',amount:200000}];
  s=applyAction(s,cashier,{id:'cash-split-1',type:'ledger',payload:{type:'payment',childId:'k',amount:500000,method:'Наличные',parts,date:'2026-12-10',category:'Обучение',note:''}},'shaxlo@x','admin@x');
  const lines=s.ledger.filter(l=>l.type==='payment');
  assert.deepEqual(lines.map(l=>[l.id,l.method,l.amount]),[['cash-split-1','Наличные',300000],['cash-split-1:1','Карта',200000]]);
  assert.equal(balance(s,'k'),500000);
  assert.throws(()=>run(s,'ledger',{type:'payment',childId:'k',amount:500000,method:'x',parts:[{method:'Наличные',amount:1}],date:'2026-12-10',category:'Обучение',note:''}),/не равна/);
  s=run(s,'void',{id:'cash-split-1:1',reason:'xato'});
  assert.equal(balance(s,'k'),1000000);
});
