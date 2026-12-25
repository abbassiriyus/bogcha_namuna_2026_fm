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

test('a discount for one month only: fixed month, then by days, then taken away',()=>{
  let s=nursery();
  s=run(s,'save',{entity:'children',row:{...s.children[0],discount:300000}});
  s=mark(s,'2026-11-02');
  s=run(s,'accrue',{month:'2026-11'});
  // the permanent discount: 2 800 000 - 300 000 every month
  assert.equal(balance(s,'k'),2500000);
  s=run(s,'monthDiscount',{childId:'k',month:'2026-11',amount:500000,note:'Aksiya'});
  assert.equal(balance(s,'k'),2000000);
  const line=s.ledger.find(l=>l.monthDiscount)!;
  assert.throws(()=>run(s,'void',{id:line.id,reason:'x'}),/карточке/);
  // only that month: December is the usual 2 500 000
  s=mark(s,'2026-12-01');
  s=run(s,'accrue',{month:'2026-12'});
  assert.equal(balance(s,'k'),4500000);
  // set again: the discount is changed, not added
  s=run(s,'monthDiscount',{childId:'k',month:'2026-11',amount:200000,note:'Kamaytirildi'});
  assert.equal(balance(s,'k'),4800000);
  s=run(s,'monthDiscount',{childId:'k',month:'2026-11',amount:0,note:'Bekor'});
  assert.equal(balance(s,'k'),5000000);
  assert.throws(()=>run(s,'monthDiscount',{childId:'k',month:'2026-11',amount:2600000,note:'x'}),/превышать/);
});

test('by days a one-month discount lowers the daily price of that month only',()=>{
  let s=run(nursery(),'billing',{mode:'days'});
  for(const d of ['02','03','04','05','06'])s=mark(s,'2026-11-'+d);
  assert.equal(balance(s,'k'),5*112000);
  // 2 800 000 - 300 000 = 2 500 000 a month -> 100 000 a day
  s=run(s,'monthDiscount',{childId:'k',month:'2026-11',amount:300000,note:'Ikki farzand'});
  assert.equal(balance(s,'k'),500000);
  assert.equal(childUsage(s,s.children[0],'2026-11').monthCost,500000);
  s=mark(s,'2026-11-09');
  assert.equal(balance(s,'k'),600000);
  s=mark(s,'2026-12-01');
  assert.equal(balance(s,'k'),600000+112000);
  // finance staff without the owner may give it; a teacher may not
  const teacher=roleViewer({id:'t',name:'Воспитатель',rights:{attendance:'edit',children:'view'}},'T');
  const accountant=roleViewer({id:'a',name:'Бухгалтер',rights:{finance:'edit',children:'view'}},'A');
  const action=(i:string)=>({id:'discount-by-'+i,type:'monthDiscount',payload:{childId:'k',month:'2026-12',amount:100000,note:'x'}});
  assert.throws(()=>applyAction(s,teacher,action('t'),'t','owner@x'),AccessDenied);
  assert.doesNotThrow(()=>applyAction(s,accountant,action('a'),'a','owner@x'));
});

test('the owner may count a month as another number of days; open months are recalculated',()=>{
  let s=run(nursery(),'billing',{mode:'days'});
  for(const d of ['02','03','04','05','06'])s=mark(s,'2026-11-'+d);
  assert.equal(balance(s,'k'),5*112000);
  s=run(s,'billing',{mode:'days',days:20});
  // 2 800 000 / 20 = 140 000 a day
  assert.equal(balance(s,'k'),5*140000);
  assert.equal(childUsage(s,s.children[0],'2026-11').monthCost,700000);
  assert.throws(()=>run(s,'billing',{mode:'days',days:40}),/от 1 до 31/);
  assert.equal(run(s,'settings',{name:'N',phone:'',address:'',billingDays:5}).settings.billingDays,20);
});

test('by days: a new price on the card reprices every open month, whole; a closed month stays',()=>{
  // the current month and the two before it (the rule follows today's date)
  const now=new Date(),cur=now.toISOString().slice(0,7);
  const back=(n:number)=>new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-n,1)).toISOString().slice(0,7);
  const prev=back(1),old=back(2);
  let s=nursery();
  s=run(s,'save',{entity:'children',row:{...s.children[0],start:old+'-01',discount:200000}});
  s=run(s,'billing',{mode:'days'});
  s=mark(s,old+'-01');
  s=run(s,'close',{month:old});
  for(const d of ['01','02','03'])s=mark(s,prev+'-'+d);
  s=mark(s,cur+'-01');
  // 2 600 000 / 25 = 104 000 a day
  assert.equal(balance(s,'k'),5*104000);
  // the discount is set to the whole fee: the open months are free, the closed one keeps its 104 000
  s=run(s,'save',{entity:'children',row:{...s.children[0],discount:2800000}});
  assert.equal(balance(s,'k'),104000);
  assert.equal(s.tuition![cur+':k'].rate,0);
  assert.equal(s.tuition![prev+':k'].rate,0);
  assert.equal(s.tuition![old+':k'].rate,2600000);
  // half the fee: 56 000 a day in the open months
  s=run(s,'save',{entity:'children',row:{...s.children[0],discount:1400000}});
  assert.equal(balance(s,'k'),104000+4*56000);
  // saving the card unchanged adds nothing
  const lines=s.ledger.length;
  s=run(s,'save',{entity:'children',row:{...s.children[0]}});
  assert.equal(s.ledger.length,lines);
});
