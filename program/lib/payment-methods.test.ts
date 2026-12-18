import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-ignore Node runs the TypeScript source directly.
import {balance, balancesByPaymentMethod, empty, paymentMethodLabel, paymentMethodList, reduce, today, type Row} from './model.ts';

function fixture() {
 let state = empty(), sequence = 0;
 state.children.push({id:'child',name:'Fixture'});
 state.staff.push({id:'staff',name:'Fixture'});
 const act=(type:string,payload:Row)=>{
  const action={type,payload,id:'pay-method-'+(++sequence)};
  state=reduce(state,action,'fixture');
  return action;
 };
 const post=(type:string,method:string,amount:number) =>
  act('ledger',{type,childId:'child',staffId:'staff',method,amount,date:today(),category:'',note:'Fixture'});
 return {get state(){return state},act,post};
}

test('add a reusable type independently of money, preserving spelling and rejecting duplicates',()=>{
 const f=fixture();
 const before=paymentMethodList(f.state);
 assert.deepEqual(before,['Наличные','Перевод','Карта']);
 const action=f.act('paymentMethod',{name:'  Namuna   Pay  '});
 assert.deepEqual(paymentMethodList(f.state),[...before,'Namuna Pay']);
 assert.equal(f.state.ledger.length,0);
 assert.equal(balance(f.state,'child'),0);
 assert.deepEqual(reduce(f.state,action,'retry'),f.state);
 for(const name of ['namuna pay','Bank o‘tkazmasi','Карта / терминал'])
  assert.throws(()=>f.act('paymentMethod',{name}),/уже есть/);
 assert.throws(()=>f.act('paymentMethod',{name:'   '}),/тип оплаты/);
 assert.throws(()=>f.act('paymentMethod',{name:'x'.repeat(61)}),/60/);
 assert.equal(paymentMethodLabel('Payme','uz'),'Payme');
 assert.equal(paymentMethodLabel('Перевод','uz'),'Perechisleniye (bank)');
 assert.equal(paymentMethodLabel('Namuna Pay','uz'),'Namuna Pay');
});

test('a receipt can create its type atomically, and all cash directions use it',()=>{
 const f=fixture();
 f.post('charge','',150000);
 f.post('payment','  Oson Pay ',100000);
 assert.deepEqual(f.state.paymentMethods,['Oson Pay']);
 assert.equal(balance(f.state,'child'),50000);
 f.post('refund','oson pay',20000);
 f.post('expense','OSON PAY',3000);
 f.post('salarypay','oson pay',2000);
 f.post('salary','Oson Pay',900000);
 // the expense goes out of cash, not out of «Oson Pay»
 assert.equal(balancesByPaymentMethod(f.state).find(x=>x.name==='Oson Pay')?.amount,78000);
 assert.deepEqual(f.state.ledger.filter(l=>l.type==='refund').map(l=>l.method),['Oson Pay']);
 const expense=f.state.ledger.find(l=>l.type==='expense')!;
 f.act('void',{id:expense.id,reason:'Test'});
 assert.equal(balancesByPaymentMethod(f.state).find(x=>x.name==='Oson Pay')?.amount,78000);
 assert.equal(balance(f.state,'child'),70000);
 assert.throws(()=>f.post('payment',' ',1000),/тип оплаты/);
 f.act('close',{month:today().slice(0,7)});
 assert.throws(()=>f.post('payment','Uncommitted',1000),/закрыт/);
 assert.ok(!paymentMethodList(f.state).includes('Uncommitted'));
});

test('existing books without a catalogue retain their methods, missing values and amounts',()=>{
 const s=empty();
 s.ledger=[
  {type:'payment',method:'Legacy Pay',amount:12000},{type:'refund',method:'legacy pay',amount:2000},
  {type:'payment',method:'Карта',amount:500},{type:'payment',method:'',amount:300},
  {type:'expense',method:'Legacy Pay',amount:200,void:true},{type:'charge',method:'Legacy Pay',amount:99999},
 ];
 const sums=Object.fromEntries(balancesByPaymentMethod(s).map(x=>[x.name,x.amount]));
 assert.equal(sums['Legacy Pay'],10000);
 assert.equal(sums['Карта'],500);
 assert.equal(sums[''],300);
 assert.equal(Object.values(sums).reduce((a,b)=>a+b,0),10800);
 assert.deepEqual(paymentMethodList(s).filter(name=>name.toLowerCase()==='legacy pay'),['Legacy Pay']);
});
