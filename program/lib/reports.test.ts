import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty,type State} from './model.ts';
import {buildReport,leftChildren} from './reports.ts';

function nursery():State {
  const s=empty();
  s.groups.push({id:'g',name:'Quyosh',capacity:10});
  s.children.push({id:'a',name:'Ali',groupId:'g',status:'Посещает',parent:'Ona',phone:'1'},{id:'b',name:'Vali',groupId:'g',status:'Выбыл'},{id:'c',name:'Soli',groupId:'g',status:'Выбыл'});
  s.attendance.push({childId:'a',date:'2026-12-01',status:'Присутствует'},{childId:'a',date:'2026-12-02',status:'Болезнь'},{childId:'a',date:'2026-11-30',status:'Присутствует'},{childId:'b',date:'2026-12-01',status:'Нет причины'});
  s.products.push({id:'r',name:'Guruch',unit:'кг',minimum:5},{id:'m',name:'Sovun',unit:'шт',minimum:2,store:'household',category:'Моющие средства'});
  s.stock.push(
    {id:'1',productId:'r',kind:'in',qty:10,price:15000,date:'2026-11-20',note:''},
    {id:'2',productId:'r',kind:'in',qty:5,price:16000,date:'2026-12-03',note:'x'},
    {id:'3',productId:'r',kind:'out',qty:4,price:16000,date:'2026-12-05',note:''},
    {id:'4',productId:'m',kind:'in',qty:6,price:5000,date:'2026-12-04',note:''});
  s.ledger.push(
    {id:'l1',type:'payment',childId:'b',amount:500000,date:'2026-12-01',category:'Обучение',method:'Наличные'},
    {id:'l2',type:'charge',childId:'c',amount:300000,date:'2026-12-01',category:'Обучение'},
    {id:'l3',type:'expense',amount:100000,date:'2026-12-02',category:'Продукты',method:'Наличные'});
  return s;
}
const dec={from:'2026-12-01',to:'2026-12-31',today:'2026-12-10'};

test('attendance for a period counts each mark once and skips days outside',()=>{
  const r=buildReport(nursery(),'attendance',dec);
  assert.deepEqual(r.rows.find(x=>x[0]==='Ali')?.slice(3),[1,0,1,0,0,2]);
  assert.deepEqual(r.rows.find(x=>x[0]==='Vali')?.slice(3),[0,0,0,0,1,1]);
  assert.equal(r.rows.some(x=>x[0]==='Soli'),false);
  assert.deepEqual(r.total?.slice(3),[1,0,1,0,1,3]);
});

test('warehouse turnover: opening, in, out, closing and value at the last receipt price',()=>{
  const r=buildReport(nursery(),'stockFood',dec);
  assert.deepEqual(r.rows,[['Guruch','','кг',10,5,80000,4,64000,11,176000]]);
  assert.equal(buildReport(nursery(),'stockHousehold',dec).rows[0][0],'Sovun');
  assert.deepEqual(buildReport(nursery(),'stockMoves',dec).rows.map(x=>x[0]),['2026-12-03','2026-12-04','2026-12-05']);
  // a reader of one warehouse only gets that warehouse in the shared reports
  assert.deepEqual(buildReport(nursery(),'stockNow',dec,new Set(['household'])).rows.map(x=>x[1]),['Sovun']);
  assert.equal(buildReport(nursery(),'stockNow',dec).total?.[7],11*16000+6*5000);
});

test('children who left: who has money with us and who owes us',()=>{
  const l=leftChildren(nursery());
  assert.deepEqual(l.owed.map(r=>r.child.id),['b']);assert.equal(l.owedSum,500000);
  assert.deepEqual(l.debt.map(r=>r.child.id),['c']);assert.equal(l.debtSum,300000);
  assert.deepEqual(buildReport(nursery(),'left',dec).rows.map(r=>[r[0],r[5],r[6]]),[['Soli',0,300000],['Vali',500000,0]]);
  assert.equal(buildReport(nursery(),'finance',dec).total?.[3],500000-100000);
});
