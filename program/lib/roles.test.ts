import assert from 'node:assert/strict';
import {test} from 'node:test';
import {balance,demo,empty,today,type Row,type State} from './model.ts';
import {administrator,identify,mayOpen,roleViewer,type Principal,type Viewer} from './roles.ts';
import {applyAction,visibleState} from './role-state.ts';
import {getState,changeState,type NurseryStore,type Snapshot} from './nursery-api.ts';

const owner:Principal={id:'site-owner',email:'owner@example.invalid'};
const staff:Principal={id:'site-employee',email:'staff@example.invalid'};
const outsider:Principal={id:'site-visitor',email:'visitor@example.invalid'};
const origin='https://nursery.example.invalid';
function fixture(initial=demo()){
  let state=structuredClone(initial),version=4,n=0;
  const store:NurseryStore={
    read:async()=>({state:structuredClone(state),version,exists:true}),
    replace:async(base,next)=>{if(base.version!==version)return false;state=structuredClone(next);version++;return true;},
  };
  const headers=(p?:Principal):Record<string,string>=>p?{'oai-authenticated-user-id':p.id,'oai-authenticated-user-email':p.email}:{};
  const get=(p?:Principal)=>getState(new Request(origin,{headers:headers(p)}),store,owner.email);
  const change=(p:Principal,type:string,payload:Row,v=version)=>changeState(new Request(origin,{method:'POST',headers:{...headers(p),origin,'Content-Type':'application/json'},body:JSON.stringify({version:v,action:{id:'role-action-'+(++n),type,payload}})}),store,owner.email);
  return {get,change,store,get state(){return state;},get version(){return version;}};
}
test('existing books bind only the configured owner, with no staff access by default',async()=>{
  const f=fixture();
  assert.equal((await f.get()).status,401);
  assert.equal((await f.get(outsider)).status,403);
  assert.ok(!Object.hasOwn(f.state,'access'));
  const original=structuredClone(f.state.children);
  const data=await (await f.get({...owner,email:'OWNER@EXAMPLE.INVALID'})).json() as {viewer:Viewer;state:State};
  assert.equal(data.viewer.kind,'admin');assert.deepEqual(data.state.children,original);
  assert.equal(f.state.access?.ownerId,owner.id);
  assert.equal((await f.get({...owner,id:'another-account'})).status,403);
  assert.equal((await f.get({...owner,email:'new-address@example.invalid'})).status,200);
  assert.equal((await f.get(owner)).headers.get('Cache-Control'),'private, no-store');
});
test('the employee account is bound on login, reads a filtered register, and uses assigned rights',async()=>{
  const f=fixture();await f.get(owner);
  await f.change(owner,'role.save',{name:'Табель',rights:{attendance:'edit'}});
  const roleId=f.state.access!.roles[0].id;
  assert.equal((await f.change(owner,'member.save',{staffId:'s0',email:staff.email,roleId})).status,200);
  const r=await (await f.get(staff)).json() as {viewer:Viewer;state:State};assert.equal(r.viewer.kind,'staff');assert.equal(r.viewer.name,f.state.staff[0].name);
  assert.equal(f.state.access!.members[0].userId,staff.id);
  assert.ok(r.state.attendance.length);assert.equal(r.state.access,undefined);assert.equal(r.state.tuition,undefined);
  assert.deepEqual(r.state.ledger,[]);assert.deepEqual(r.state.staff,[]);assert.deepEqual(r.state.audit,[]);
  assert.deepEqual(Object.keys(r.state.children[0]).sort(),['id','name','groupId','start','status'].sort());
  assert.equal((await f.get({...staff,id:'another-employee'})).status,403);
  assert.equal((await f.change(staff,'attendance',{children:['c0'],date:today(),status:'Пробный день'})).status,200);
  assert.equal(balance(f.state,'c0'),-60000);
  assert.equal((await f.change(staff,'role.save',{name:'other',rights:{}})).status,403);
  assert.equal((await f.change(staff,'member.revoke',{staffId:'s0'})).status,403);
  assert.equal((await f.change(staff,'accrue',{month:today().slice(0,7)})).status,403);
  assert.equal((await f.change(staff,'ledger',{type:'payment'})).status,403);
  assert.equal((await f.change(staff,'close',{month:today().slice(0,7)})).status,403);
  assert.equal((await f.change(owner,'role.remove',{roleId})).status,400);
  await f.change(owner,'role.save',{roleId,name:'Только чтение',rights:{attendance:'view'}});
  assert.equal((await f.change(staff,'attendance',{children:['c0'],date:today(),status:'Присутствует'})).status,403);
  assert.equal((await f.get(staff)).status,200);
  await f.change(owner,'member.revoke',{staffId:'s0'});assert.equal((await f.get(staff)).status,403);
  assert.equal((await f.change(owner,'role.remove',{roleId})).status,200);
});
test('assignments are unique, changing email releases the old account, and leaving staff loses access',async()=>{
  const f=fixture();await f.get(owner);
  assert.equal((await f.change(owner,'role.save',{name:'Администратор',rights:{}})).status,400);
  assert.equal((await f.change(owner,'role.save',{name:'R',rights:{roles:'edit'}})).status,400);
  assert.equal((await f.change(owner,'role.save',{name:'R',rights:{reports:'edit'}})).status,400);
  await f.change(owner,'role.save',{name:'Учёт',rights:{expenses:'edit'}});
  assert.equal((await f.change(owner,'role.save',{name:' учёт ',rights:{}})).status,400);
  const roleId=f.state.access!.roles[0].id;
  const assign=(id:string,email:string)=>f.change(owner,'member.save',{staffId:id,email,roleId});
  assert.equal((await assign('s0',owner.email)).status,400);
  await assign('s0',staff.email);await f.get(staff);
  assert.equal((await assign('s1',staff.email.toUpperCase())).status,400);
  await assign('s0',outsider.email);assert.equal((await f.get(staff)).status,403);
  assert.equal((await f.get(outsider)).status,200);
  await f.change(owner,'save',{entity:'staff',row:{...f.state.staff[0],status:'Не работает'}});
  assert.equal((await f.get(outsider)).status,403);
  await f.change(owner,'save',{entity:'staff',row:{...f.state.staff[0],status:'Работает'}});
  assert.equal((await f.get(outsider)).status,403);
  assert.equal((await f.change(owner,'role.save',{roleId,name:'Устаревшая форма',rights:{}},1)).status,409);
});
test('reports, kitchen, cash and stock expose only the data their screens use',()=>{
  const s=demo();let n=0;
  const grant=(rights:Parameters<typeof roleViewer>[0]['rights'])=>roleViewer({id:'role',name:'Test',rights},'Test employee');
  const reports=visibleState(s,grant({reports:'view'}));
  assert.ok(reports.summaries![today().slice(0,7)].received>0);assert.deepEqual(reports.ledger,[]);assert.deepEqual(reports.children,[]);
  const kitchen=visibleState(s,grant({food:'edit'}));assert.ok(kitchen.portionsByDate![today()]>0);
  assert.deepEqual(kitchen.attendance,[]);assert.deepEqual(kitchen.staff,[]);assert.ok(kitchen.children.every(c=>c.allergy&&!c.phone&&!c.fee));
  const cash=visibleState(s,grant({expenses:'edit'}));assert.ok(cash.cashTotals!.length);assert.ok(cash.ledger.every(l=>l.type==='expense'));
  const inventory=visibleState(s,grant({stock:'view'}));assert.ok(inventory.stock.length);assert.deepEqual(inventory.ledger,[]);
  assert.equal(mayOpen(grant({staff:'edit'}),'roles'),false);assert.equal(mayOpen(administrator(),'roles'),true);
  const expense=s.ledger.find(l=>l.type==='expense')!,pay=s.ledger.find(l=>l.type==='payment')!;
  const cancel=(id:string)=>applyAction(s,grant({expenses:'edit'}),{type:'void',id:'cancel-test-'+ ++n,payload:{id,reason:'Test'}},staff.id,owner.email);
  assert.ok(cancel(expense.id).ledger.find(l=>l.id===expense.id)?.void);
  assert.throws(()=>cancel(pay.id),/прав/);
});
test('first-login compare-and-swap rechecks revocation before disclosing data',async()=>{
  const state=empty();
  state.staff=[{id:'s',name:'Test',status:'Работает'}];
  state.access={ownerId:owner.id,roles:[{id:'r',name:'Test',rights:{finance:'view'}}],members:[{staffId:'s',email:staff.email,roleId:'r'}]};
  let read=0;
  const store:NurseryStore={read:async():Promise<Snapshot>=>({exists:true,version:++read,state:structuredClone(state)}),
    replace:async()=>{state.access!.members=[];return false;}};
  const result=await getState(new Request(origin,{headers:{'oai-authenticated-user-id':staff.id,'oai-authenticated-user-email':staff.email}}),store,owner.email);
  assert.equal(result.status,403);assert.ok(!Object.hasOwn(await result.json() as Row,'state'));
  assert.equal(identify(state,staff,owner.email).viewer.kind,'none');
});
