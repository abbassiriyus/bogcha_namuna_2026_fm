import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-ignore Node runs the TypeScript source directly.
import { balance, empty, reduce } from './model.ts';
// @ts-ignore Node runs the TypeScript source directly.
import { buildAttendanceRegister, registerExportRows, shiftRegisterMonth } from './attendance-register.ts';

const month='2024-02', asOf='2024-02-26';
function nursery() {
  const s=empty();
  s.groups=[{id:'a',name:'Group A'}, {id:'b',name:'Group B'}];
  const base={groupId:'a',status:'Посещает',start:'2024-02-08',plan:'За день',fee:100000,discount:0};
  s.children=[
    {...base,id:'one',name:'One'}, {...base,id:'two',name:'Two',groupId:'b'},
    {...base,id:'former',name:'Former',status:'Выбыл'}, {...base,id:'waiting',name:'Waiting',status:'Ожидание'},
    {...base,id:'later',name:'Later',start:'2024-03-01'},
  ];
  return s;
}

test('the register uses calendar days, including leap day, and changes years correctly',()=>{
  const s=nursery();
  assert.equal(buildAttendanceRegister(s,month,'',asOf).days.at(-1)?.iso,'2024-02-29');
  assert.equal(buildAttendanceRegister(s,'2025-02','',asOf).days.length,28);
  assert.equal(buildAttendanceRegister(s,'2024-04','',asOf).days.length,30);
  assert.equal(buildAttendanceRegister(s,'2024-01','',asOf).days.length,31);
  assert.equal(shiftRegisterMonth('2024-12',1),'2025-01');
  assert.equal(shiftRegisterMonth('2025-01',-1),'2024-12');
});

test('roster, absence reasons and spreadsheet totals follow the selected month and group',()=>{
  const s=nursery();
  s.attendance=[
    {childId:'one',date:'2024-02-08',status:'Присутствует'},
    {childId:'one',date:'2024-02-09',status:'Болезнь'},
    {childId:'one',date:'2024-02-10',status:'По заявлению'},
    {childId:'one',date:'2024-02-13',status:'Пробный день'},
    {childId:'former',date:'2024-02-12',status:'Нет причины'},
    {childId:'two',date:'2024-02-08',status:'Присутствует'},
    {childId:'one',date:'2024-01-29',status:'Присутствует'},
  ];
  const register=buildAttendanceRegister(s,month,'a',asOf);
  assert.deepEqual(register.rows.map(row=>row.child.id),['one','former']);
  assert.deepEqual(register.totals,{present:2,trial:1,absent:3,sick:1,leave:1,unexplained:1});
  assert.equal(register.presentByDay[12],1);
  assert.equal(register.rows[0].cells[0].eligible,false);
  assert.equal(register.rows[0].cells[25].editable,true);
  assert.equal(register.rows[0].cells[26].editable,false);
  assert.equal(register.rows[1].cells[11].editable,true);
  assert.equal(register.rows[1].cells[12].editable,false);
  assert.equal(buildAttendanceRegister(s,month,'',asOf).presentByDay[7],2);
  const csv=registerExportRows(register,(key)=>'tr '+key);
  assert.equal(csv[0].length,37);
  assert.equal(csv[1][2],'');
  assert.equal(csv[1][9],'tr Присутствует');
  assert.equal(csv[1][14],'tr Пробный день');
  assert.equal(csv[1][27],'tr Не отмечен');
  assert.equal(csv[1][28],'');
  assert.deepEqual(csv.at(-1)?.slice(-6),[2,1,3,1,1,1]);
  s.closed=[month];
  const archived=buildAttendanceRegister(s,month,'a',asOf);
  assert.ok(archived.rows.every(row=>row.cells.every(cell=>!cell.editable)));
  assert.deepEqual(archived.totals,register.totals);
});

test('register edits, daily journal and tuition use the same recorded mark',()=>{
  let s=nursery(), seq=0;
  const day='2024-02-14';
  function mark(status:string) { s=reduce(s,{id:'register-edit-'+(++seq),type:'attendance',payload:{date:day,status,children:['one']}},'test'); }
  const view=()=>buildAttendanceRegister(s,month,'a',asOf);
  mark('Присутствует'); mark('Присутствует');
  assert.equal(view().totals.present,1);
  assert.equal(balance(s,'one'),100000);
  mark('Болезнь');
  assert.equal(s.attendance.find(x=>x.childId==='one'&&x.date===day)?.status,'Болезнь');
  assert.equal(view().rows[0].cells[13].status,'Болезнь');
  assert.equal(view().totals.absent,1);
  assert.equal(balance(s,'one'),0);
  mark('Не отмечен');
  assert.equal(s.attendance.length,0);
  assert.equal(view().totals.absent,0);
});
