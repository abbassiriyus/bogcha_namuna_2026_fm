import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty,type Row,type State} from './model.ts';
import {childUsage,filterUsage,usageRows,usageTotals} from './usage.ts';

function nursery(child:Partial<Row>={}):State {
  const s=empty();
  s.children.push({id:'k',name:'Bola',plan:'Месячный',fee:2800000,discount:0,start:'2026-12-01',status:'Посещает',groupId:'g',...child});
  return s;
}
const came=(s:State,...dates:string[])=>dates.forEach(date=>s.attendance.push({childId:'k',date,status:'Присутствует'}));
const pay=(s:State,amount:number,date:string,extra:Row={})=>s.ledger.push({id:'p'+s.ledger.length,type:'payment',childId:'k',amount,date,category:'Обучение',void:false,...extra});

test('came one day, paid the whole month: one day is used, 24 days of money are left',()=>{
  const s=nursery();came(s,'2026-12-07');pay(s,2800000,'2026-12-07');
  const u=childUsage(s,s.children[0],'2026-12');
  assert.equal(u.rate,112000);
  assert.equal(u.monthDays,1);assert.equal(u.monthCost,112000);
  assert.equal(u.paid,2800000);assert.equal(u.paidDays,25);
  assert.equal(u.left,2688000);assert.equal(u.leftDays,24);
});

test('more than 25 days in a month costs the tariff from the card, not more',()=>{
  const s=nursery();
  for(let d=1;d<=28;d++)came(s,'2026-12-'+String(d).padStart(2,'0'));
  const u=childUsage(s,s.children[0],'2026-12');
  assert.equal(u.monthDays,28);assert.equal(u.monthCost,2800000);assert.equal(u.left,-2800000);
});

test('debt: came 10 days, paid nothing; the discount lowers the daily price',()=>{
  const s=nursery({discount:300000});
  for(let d=1;d<=10;d++)came(s,'2026-12-'+String(d).padStart(2,'0'));
  const u=childUsage(s,s.children[0],'2026-12');
  assert.equal(u.rate,100000);assert.equal(u.monthCost,1000000);assert.equal(u.left,-1000000);assert.equal(u.leftDays,0);
});

test('money left carries over months; later months, void, trial and other payments do not count',()=>{
  const s=nursery({start:'2026-11-01'});
  came(s,'2026-11-03','2026-11-04','2026-12-01');
  s.attendance.push({childId:'k',date:'2026-12-02',status:'Пробный день'},{childId:'k',date:'2026-12-03',status:'Болезнь'});
  came(s,'2027-01-10');
  pay(s,2800000,'2026-11-01');
  pay(s,500000,'2026-12-05',{void:true});
  pay(s,300000,'2026-12-05',{category:'Вступительный взнос'});
  pay(s,2800000,'2027-01-02');
  s.ledger.push({id:'r',type:'refund',childId:'k',amount:112000,date:'2026-12-20',category:'Обучение',void:false});
  const u=childUsage(s,s.children[0],'2026-12');
  assert.equal(u.monthDays,1);assert.equal(u.monthCost,112000);
  assert.equal(u.paid,2800000-112000);assert.equal(u.monthPaid,-112000);
  assert.equal(u.cost,3*112000);assert.equal(u.left,2800000-112000-3*112000);assert.equal(u.leftDays,21);
});

test('a daily tariff costs its own price per day without the 25-day cap; totals add up',()=>{
  const s=nursery({plan:'За день',fee:100000});
  for(let d=1;d<=27;d++)came(s,'2026-12-'+String(d).padStart(2,'0'));
  pay(s,3000000,'2026-12-01');
  const rows=usageRows(s,'2026-12');
  assert.equal(rows[0].monthCost,2700000);assert.equal(rows[0].left,300000);assert.equal(rows[0].leftDays,3);
  const t=usageTotals(rows);
  assert.deepEqual([t.left,t.debt,t.withMoney,t.inDebt,t.monthDays],[300000,0,1,0,27]);
});

test('forecast: comes on every school day left in the month without paying more',()=>{
  // December 2026: the 10th is a Thursday; school days from the 10th to the 31st: 16 (Mon-Fri) or 19 (Mon-Sat)
  const s=nursery();came(s,'2026-12-07');pay(s,2800000,'2026-12-07');
  const five=childUsage(s,s.children[0],'2026-12',{today:'2026-12-10',week:5});
  assert.equal(five.aheadDays,16);assert.equal(five.endMonthDays,17);
  assert.equal(five.endMonthCost,17*112000);assert.equal(five.endLeft,2800000-17*112000);
  const six=childUsage(s,s.children[0],'2026-12',{today:'2026-12-10',week:6});
  assert.equal(six.aheadDays,19);assert.equal(six.endMonthDays,20);assert.equal(six.endLeft,2800000-20*112000);
  // a day already marked (absent or present) is not counted again; the tariff caps the month
  s.attendance.push({childId:'k',date:'2026-12-10',status:'Болезнь'});
  assert.equal(childUsage(s,s.children[0],'2026-12',{today:'2026-12-10',week:5}).aheadDays,15);
  for(let d=1;d<=9;d++)came(s,'2026-12-'+String(d).padStart(2,'0'));
  const full=childUsage(s,s.children[0],'2026-12',{today:'2026-12-11',week:6});
  assert.equal(full.endMonthCost,2800000);assert.equal(full.endLeft,0);
  // a past month and a child who left get no forecast
  assert.equal(childUsage(s,s.children[0],'2026-11',{today:'2026-12-10',week:6}).aheadDays,0);
  s.children[0].status='Выбыл';
  assert.equal(childUsage(s,s.children[0],'2026-12',{today:'2026-12-10',week:6}).aheadDays,0);
});

test('filters: paid this month, not paid, in debt, debt at the end of the month, money left',()=>{
  const s=nursery();
  s.children.push({id:'b',name:'Ikkinchi',plan:'Месячный',fee:2500000,discount:0,start:'2026-12-01',status:'Посещает',groupId:'g'});
  came(s,'2026-12-01');pay(s,2800000,'2026-12-01');
  s.attendance.push({childId:'b',date:'2026-12-01',status:'Присутствует'});
  const rows=usageRows(s,'2026-12',{today:'2026-12-10',week:6});
  const ids=(f:Parameters<typeof filterUsage>[1])=>filterUsage(rows,f).map(r=>r.child.id);
  assert.deepEqual(ids('paidMonth'),['k']);assert.deepEqual(ids('unpaidMonth'),['b']);
  assert.deepEqual(ids('debt'),['b']);assert.deepEqual(ids('money'),['k']);
  assert.deepEqual(ids('endDebt'),['b']);
  assert.equal(usageTotals(rows).endInDebt,1);
});
