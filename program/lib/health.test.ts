import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty,reduce,type Row,type State} from './model.ts';
import {roleViewer} from './roles.ts';
import {AccessDenied,applyAction,visibleState} from './role-state.ts';
import {healthJournal,journalHtml,journalRows,parseTemperature,sheets} from './health.ts';

let n=0;
const run=(s:State,type:string,payload:Row)=>reduce(s,{id:'health-test-'+ ++n,type,payload},'owner');
function nursery(){
  let s=empty();
  s.groups.push({id:'g',name:'Karamelki',capacity:20},{id:'h',name:'Boshqa',capacity:20});
  for(const [id,name,g] of [['a','Aliyev Ali','g'],['b','Bakirova Bonu','g'],['c','Valiyev Vali','h']])
    s=run(s,'save',{entity:'children',row:{id,name,birth:'2022-01-01',start:'2026-11-01',groupId:g,status:'Посещает',plan:'Месячный',fee:1000000,discount:0}});
  s=run(s,'save',{entity:'staff',row:{id:'nurse',name:'Hamshira',role:'Медсестра',salary:0,status:'Работает'}});
  s.access={roles:[{id:'r',name:'Hamshira',rights:{health:'edit'}}],members:[{staffId:'nurse',email:'hamshira@x',roleId:'r'}]};
  return s;
}
const nurse=roleViewer({id:'r',name:'Hamshira',rights:{health:'edit'}},'Hamshira','nurse');

test('temperatures are read with a comma or a dot, wrong ones refused',()=>{
  assert.equal(parseTemperature('36,6'),36.6);
  assert.equal(parseTemperature(' 37.25 '),37.3);
  assert.equal(parseTemperature(''),undefined);
  assert.equal(parseTemperature('366'),null);
});

test('the nurse writes a day, corrects it and an empty row removes it; she sees only names, not money',()=>{
  let s=nursery();
  s=applyAction(s,nurse,{id:'health-action-1',type:'health',payload:{date:'2026-12-09',rows:[{childId:'a',temp:36.6,skin:'toza',mouth:'toza'},{childId:'b',temp:37.4,skin:'toshma',mouth:'toza'}]}},'hamshira','owner@x');
  assert.equal(s.health!.length,2);
  s=applyAction(s,nurse,{id:'health-action-2',type:'health',payload:{date:'2026-12-09',rows:[{childId:'b',temp:36.9,skin:'toza',mouth:'toza'},{childId:'a',temp:null,skin:'',mouth:''}]}},'hamshira','owner@x');
  assert.deepEqual(s.health!.map(h=>[h.childId,h.temp]),[['b',36.9]]);
  assert.throws(()=>applyAction(s,nurse,{id:'health-action-3',type:'health',payload:{date:'2026-12-09',rows:[{childId:'a',temp:44}]}},'hamshira','owner@x'),/Температура/);
  assert.throws(()=>applyAction(s,nurse,{id:'health-action-4',type:'health',payload:{date:'2099-01-01',rows:[{childId:'a',temp:36.6}]}},'hamshira','owner@x'),/будущие/);
  // other sections stay closed
  assert.throws(()=>applyAction(s,nurse,{id:'health-action-5',type:'ledger',payload:{type:'payment',childId:'a',amount:1,date:'2026-12-09',method:'x',category:'Обучение',note:''}},'hamshira','owner@x'),AccessDenied);
  const seen=visibleState(s,nurse);
  assert.equal(seen.children.length,3);
  assert.equal(seen.children[0].fee,undefined);
  assert.equal(seen.ledger.length,0);
  assert.equal(seen.health!.length,1);
  assert.equal(seen.groups.length,2);
});

test('the journal: a group, the dates with records, six dates to a sheet, printable rows padded to 30',()=>{
  let s=nursery();
  const days=['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-07','2026-12-08'];
  for(const d of days)s=run(s,'health',{date:d,rows:[{childId:'a',temp:36.6,skin:'toza',mouth:'toza'},{childId:'c',temp:36.7,skin:'toza',mouth:'toza'}]});
  const j=healthJournal(s,{from:'2026-12-01',to:'2026-12-31',groupId:'g'});
  assert.deepEqual(j.children.map(c=>c.id),['a','b']);
  assert.equal(j.dates.length,7);
  assert.equal(sheets(j.dates).length,2);
  const html=journalHtml(j,{title:'Jurnal',name:'F.I.Sh',date:'Sana',columns:['Tana harorati','Terisi','Og‘iz bo‘shlig‘i'],group:'Karamelki',period:'dekabr',empty:'yo‘q'});
  assert.equal((html.match(/class="sheet"/g)||[]).length,2);
  assert.ok(html.includes('Aliyev Ali')&&html.includes('Sana: 01.12.2026')&&html.includes('36,6'));
  assert.equal((html.match(/<tr><td class="n">/g)||[]).length,60);
  const one=healthJournal(s,{from:'2026-12-01',to:'2026-12-31',childIds:['c']});
  assert.deepEqual(one.children.map(c=>c.id),['c']);
  assert.equal(journalRows(one,{name:'F.I.Sh',columns:['T','T','O']})[0].length,2+21);
});
