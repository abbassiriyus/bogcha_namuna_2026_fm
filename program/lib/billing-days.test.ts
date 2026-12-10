import assert from 'node:assert/strict';
import {test} from 'node:test';
import {balance,empty,reduce,type Row,type State} from './model.ts';
import {administrator,roleViewer} from './roles.ts';
import {AccessDenied,applyAction} from './role-state.ts';
import {childUsage} from './usage.ts';

let n=0;
const run=(s:State,type:string,payload:Row)=>reduce(s,{id:'billing-test-'+ ++n,type,payload},'owner');
function nursery(){
  let s=empty();
  s.groups.push({id:'g',name:'G',capacity:20});
  s=run(s,'save',{entity:'children',row:{id:'k',name:'Bola',birth:'2023-01-01',start:'2026-11-01',groupId:'g',status:'Посещает',plan:'Месячный',fee:2800000,discount:0}});
  return s;
}
const mark=(s:State,date:string,status='Присутствует')=>run(s,'attendance',{date,children:['k'],status});
const pay=(s:State,amount:number,date:string)=>run(s,'ledger',{type:'payment',childId:'k',amount,date,method:'Наличные',category:'Обучение',note:''});

test('switching to days: a paid month the child barely used leaves an advance for the next month',()=>{
  let s=nursery();
  s=pay(s,2800000,'2026-11-01');
  for(const d of ['02','03','04','05','06','07','09','10','11'])s=mark(s,'2026-11-'+d);
  s=mark(s,'2026-12-07');
  // the old way: a full tariff for each month with a visit
  assert.equal(balance(s,'k'),2800000);
  s=run(s,'billing',{mode:'days'});
  // 10 days x 112 000 = 1 120 000 used, 2 800 000 paid -> 1 680 000 advance
  assert.equal(balance(s,'k'),-1680000);
  assert.equal(-balance(s,'k'),childUsage(s,s.children[0],'2026-12').left);
  // switching again does not count twice
  s=run(s,'billing',{mode:'days'});
  assert.equal(balance(s,'k'),-1680000);
});

test('by days: every visit adds 1/25 of the tariff, a cancelled visit takes it back, the month stops at the tariff',()=>{
  let s=run(nursery(),'billing',{mode:'days'});
  s=pay(s,2800000,'2026-11-01');
  s=mark(s,'2026-11-02');
  assert.equal(balance(s,'k'),-2800000+112000);
  s=mark(s,'2026-11-02','Болезнь');
  assert.equal(balance(s,'k'),-2800000);
  for(let d=1;d<=27;d++)s=mark(s,'2026-11-'+String(d).padStart(2,'0'));
  assert.equal(balance(s,'k'),0);
  // the lines made by the visits cannot be cancelled by hand
  const line=s.ledger.find(l=>l.byDays&&l.type==='charge')!;
  assert.throws(()=>run(s,'void',{id:line.id,reason:'test'}),/посещаемости/);
});

test('the advance can be refunded; the monthly accrual adds nothing for days not come',()=>{
  let s=run(nursery(),'billing',{mode:'days'});
  s=pay(s,2800000,'2026-12-01');
  s=mark(s,'2026-12-01');s=mark(s,'2026-12-02');
  s=run(s,'accrue',{month:'2026-12'});
  assert.equal(balance(s,'k'),-2800000+224000);
  s=run(s,'ledger',{type:'refund',childId:'k',amount:2576000,date:'2026-12-03',method:'Наличные',category:'Обучение',note:'Ребёнок больше не ходит'});
  assert.equal(balance(s,'k'),0);
});

test('closed months are not recalculated, and only the owner switches the billing',()=>{
  let s=nursery();
  s=mark(s,'2026-11-02');
  s=run(s,'close',{month:'2026-11'});
  s=run(s,'billing',{mode:'days'});
  assert.equal(balance(s,'k'),2800000);
  const accountant=roleViewer({id:'a',name:'Бухгалтер',rights:{finance:'edit'}},'A');
  assert.throws(()=>applyAction(s,accountant,{id:'x-billing',type:'billing',payload:{mode:'month'}},'a','owner@example.invalid'),AccessDenied);
  assert.equal(applyAction(s,administrator(),{id:'y-billing',type:'billing',payload:{mode:'month'}},'o','owner@example.invalid').settings.billing,'month');
  // the settings form cannot switch it
  assert.equal(run(s,'settings',{name:'N',phone:'',address:'',billing:'month'}).settings.billing,'days');
});
