import assert from 'node:assert/strict';
import {test} from 'node:test';
import {demo,today,type Row} from './model.ts';
import {administrator,coverageManagerRights,mayAdd,mayWrite,roleViewer} from './roles.ts';
import {applyAction,demoWithRoles} from './role-state.ts';

const manager=roleViewer({id:'coverage',name:'Менеджер охвата',rights:coverageManagerRights},'Manager');
let n=0;
const run=(state:ReturnType<typeof demo>,viewer:typeof manager,type:string,payload:Row)=>
  applyAction(state,viewer,{id:'coverage-test-'+ ++n,type,payload},'actor','owner@example.invalid');
function fresh(){
  const s=demo();
  s.attendance=s.attendance.filter(a=>a.date!==today());
  return s;
}
const mark=(s:ReturnType<typeof demo>,childId:string)=>s.attendance.find(a=>a.childId===childId&&a.date===today());

test('the coverage manager adds attendance and children but cannot change them',()=>{
  assert.equal(mayAdd(manager,'attendance'),true);assert.equal(mayWrite(manager,'attendance'),false);
  let s=fresh();
  s=run(s,manager,'attendance',{date:today(),children:['c1'],status:'Болезнь'});
  assert.equal(mark(s,'c1')?.status,'Болезнь');
  assert.throws(()=>run(s,manager,'attendance',{date:today(),children:['c1'],status:'Присутствует'}),/администратор/);
  assert.throws(()=>run(s,manager,'attendance',{date:today(),children:['c3'],status:'Не отмечен'}),/администратор/);
  s=run(s,administrator(),'attendance',{date:today(),children:['c1'],status:'Присутствует'});
  assert.equal(mark(s,'c1')?.status,'Присутствует');

  const child={...s.children[1],id:'new-child',name:'Yangi bola'};
  s=run(s,manager,'save',{entity:'children',row:child});
  assert.ok(s.children.some(c=>c.id==='new-child'));
  assert.throws(()=>run(s,manager,'save',{entity:'children',row:{...child,name:'Changed'}}),/прав/);
  assert.throws(()=>run(s,manager,'save',{entity:'groups',row:s.groups[0]}),/прав/);
  assert.throws(()=>run(s,manager,'ledger',{type:'payment'}),/прав/);
});

test('arrival and departure use the server clock once, and only the administrator edits them',()=>{
  let s=fresh();
  s=run(s,manager,'arrival',{date:today(),childId:'c4',kind:'arrived',time:'06:00'});
  const arrived=mark(s,'c4')!;
  assert.equal(arrived.status,'Присутствует');assert.match(arrived.arrived,/^\d\d:\d\d$/);
  assert.throws(()=>run(s,manager,'arrival',{date:today(),childId:'c4',kind:'arrived'}),/администратор/);
  s=run(s,manager,'arrival',{date:today(),childId:'c4',kind:'left'});
  assert.ok(mark(s,'c4')!.left>=arrived.arrived);
  assert.throws(()=>run(s,manager,'arrival',{date:today(),childId:'c4',kind:'left'}),/администратор/);
  assert.throws(()=>run(s,manager,'arrival',{date:'2020-01-01',childId:'c4',kind:'arrived'}),/сегодня/);

  s=run(s,administrator(),'arrival',{date:today(),childId:'c4',kind:'left',time:''});
  s=run(s,administrator(),'arrival',{date:today(),childId:'c4',kind:'arrived',time:'08:05'});
  s=run(s,administrator(),'arrival',{date:today(),childId:'c4',kind:'left',time:'17:40'});
  assert.deepEqual([mark(s,'c4')!.arrived,mark(s,'c4')!.left],['08:05','17:40']);
  assert.throws(()=>run(s,administrator(),'arrival',{date:today(),childId:'c4',kind:'left',time:'07:00'}),/раньше/);
  // Times stay with a present mark and disappear once the day is marked as an absence.
  s=run(s,administrator(),'attendance',{date:today(),children:['c4'],status:'Присутствует'});
  assert.equal(mark(s,'c4')!.arrived,'08:05');
  s=run(s,administrator(),'attendance',{date:today(),children:['c4'],status:'Болезнь'});
  assert.equal(mark(s,'c4')!.arrived,undefined);
  assert.throws(()=>run(s,manager,'arrival',{date:today(),childId:'c4',kind:'arrived'}),/администратор/);
});

test('the coverage role is accepted by the role editor and offered in the demo',async()=>{
  const s=demoWithRoles();
  assert.ok(s.access!.roles.some(r=>r.name==='Менеджер охвата'&&r.rights.attendance==='add'));
  const saved=run(s,administrator(),'role.save',{name:'Qamrov',rights:coverageManagerRights});
  assert.ok(saved.access!.roles.some(r=>r.name==='Qamrov'));
  assert.throws(()=>run(s,administrator(),'role.save',{name:'Bad',rights:{finance:'add'}}),/права/);
});
