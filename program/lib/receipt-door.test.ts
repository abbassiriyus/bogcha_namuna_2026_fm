import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty,stockBalance,type State} from './model.ts';
import {callsHook,callsReference,type NurseryStore,type Snapshot} from './nursery-api.ts';

// The receipts bot's door: what a person may write, and the confirmed receipt written as that person.
const secret='s'.repeat(40);
function garden(){
  const s=empty();
  s.staff.push({id:'sh',name:'Kassir',status:'Работает'},{id:'om',name:'Omborchi',status:'Работает'});
  s.products.push({id:'butter',name:'Сарёг',unit:'кг',minimum:0,pack:0.3});
  s.access={ownerId:'owner-id',roles:[{id:'kassa',name:'Kassir',rights:{cash:'edit',expenses:'edit'}},{id:'store',name:'Omborchi',rights:{stock:'edit'}}],
    members:[{staffId:'sh',email:'kassa@x',roleId:'kassa',userId:'u-sh'},{staffId:'om',email:'ombor@x',roleId:'store',userId:'u-om'}]};
  return s;
}
function memory(state:State):NurseryStore&{now:()=>Snapshot}{
  let snap:Snapshot={state,version:1,exists:true};
  return {now:()=>snap,read:async()=>structuredClone(snap),replace:async(base,next)=>{if(base.version!==snap.version)return false;snap={state:next,version:snap.version+1,exists:true};return true;}};
}
const post=(body:unknown)=>new Request('http://app/api/calls-hook',{method:'POST',headers:{'x-namuna-calls':secret,'Content-Type':'application/json'},body:JSON.stringify(body)});
const owner={id:'owner-id',email:'owner@x'};
const expense={id:'rcpt-aa-0',type:'ledger',payload:{type:'expense',amount:32000,date:'2026-12-24',method:'Наличные',category:'Продукты',note:'Чек'}};
const stockIn={id:'rcpt-aa-1',type:'stock',payload:{productId:'butter',kind:'in',qty:0.6,price:32000/0.6,sum:32000,date:'2026-12-24',note:'Чек',entered:{qty:2,key:'pack',factor:0.3}}};

test('the bot learns what the person may write and sees the products, nothing for a stranger',async()=>{
  const store=memory(garden());
  const ask=(id:string,email:string)=>callsReference(new Request('http://app/api/calls-hook?receipt=1',{headers:{'x-namuna-calls':secret,'x-namuna-person-id':id,'x-namuna-person-email':email}}),store,secret,'owner@x');
  const cashier=await (await ask('u-sh','kassa@x')).json() as any;
  assert.deepEqual(cashier.rights,{expenses:true,stock:false,supplies:false,send:true});
  assert.equal(cashier.products[0].pack,0.3);
  assert.equal((await ask('u-x','who@x')).status,403);
  const noWord=await callsReference(new Request('http://app/api/calls-hook?receipt=1',{headers:{'x-namuna-person-id':'owner-id','x-namuna-person-email':'owner@x'}}),store,secret,'owner@x');
  assert.equal(noWord.status,404);
});

test('a confirmed receipt is written as the owner: the expense and the butter in kg, once even if sent twice',async()=>{
  const store=memory(garden());
  for(let i=0;i<2;i++){
    const r=await callsHook(post({receipt:{person:owner,actions:[expense,stockIn]}}),store,secret,'owner@x');
    assert.equal(r.status,200,await r.clone().text());
  }
  const s=store.now().state;
  assert.equal(s.ledger.filter(l=>l.type==='expense').length,1);
  assert.equal(s.ledger[0].method,'Наличные');
  assert.equal(stockBalance(s,'butter'),0.6);
  assert.equal(s.stock[0].sum,32000);
});

test('rights are the person’s own: a cashier without the warehouse writes nothing of a receipt with stock lines',async()=>{
  const store=memory(garden());
  const r=await callsHook(post({receipt:{person:{id:'u-sh',email:'kassa@x'},actions:[expense,stockIn]}}),store,secret,'owner@x');
  assert.equal(r.status,403);
  assert.equal(store.now().state.ledger.length,0);
  const ok=await callsHook(post({receipt:{person:{id:'u-sh',email:'kassa@x'},actions:[expense]}}),store,secret,'owner@x');
  assert.equal(ok.status,200);
  assert.equal(store.now().state.ledger.length,1);
});

test('only expenses, warehouse receipts and new products pass this door',async()=>{
  const store=memory(garden());
  for(const action of [{id:'rcpt-x-1',type:'ledger',payload:{type:'payment',amount:1,date:'2026-12-24',method:'Наличные',category:'x',note:'',childId:'c'}},
    {id:'rcpt-x-2',type:'stock',payload:{...stockIn.payload,kind:'out'}},{id:'rcpt-x-3',type:'removeChild',payload:{id:'c'}},{id:'other-1',type:'ledger',payload:expense.payload}]){
    const r=await callsHook(post({receipt:{person:owner,actions:[action]}}),store,secret,'owner@x');
    assert.equal(r.status,400,action.id);
  }
  assert.equal(store.now().version,1);
});
