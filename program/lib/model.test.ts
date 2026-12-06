import { strict as assert } from 'node:assert';
// @ts-ignore Node test runner imports TypeScript directly.
import { empty, reduce, balance, stockBalance, today } from './model.ts';
let s=empty();let n=0;const run=(type:string,payload:any)=>s=reduce(s,{id:'test-action-'+(++n),type,payload},'test');
const d=today(),month=d.slice(0,7);
run('save',{entity:'groups',row:{id:'g',name:'Group',capacity:1}});
run('save',{entity:'children',row:{id:'c',name:'Child',birth:'2022-01-01',start:month+'-01',groupId:'g',status:'Посещает',fee:2000000,discount:0,plan:'Месячный'}});
assert.throws(()=>run('save',{entity:'children',row:{...s.children[0],id:'c2'}}),/свободных мест/);
run('accrue',{month});run('accrue',{month});assert.equal(s.ledger.length,1);assert.equal(balance(s,'c'),2000000);
run('ledger',{type:'payment',childId:'c',amount:1500000,date:d,note:'',category:'',method:'Наличные'});assert.equal(balance(s,'c'),500000);
run('ledger',{type:'payment',childId:'c',amount:750000,date:d,note:'',category:'',method:'Наличные'});assert.equal(balance(s,'c'),-250000);
run('void',{id:s.ledger[2].id,reason:'Mistake'});assert.equal(balance(s,'c'),500000);assert.equal(s.ledger.length,3);
run('close',{month});assert.throws(()=>run('attendance',{date:d,children:['c'],status:'Присутствует'}),/закрыт/);assert.throws(()=>run('void',{id:s.ledger[1].id,reason:'x'}),/закрыт/);run('close',{month});
run('attendance',{date:d,children:['c'],status:'Присутствует'});run('attendance',{date:d,children:['c'],status:'Болезнь'});assert.equal(s.attendance.length,1);assert.equal(s.attendance[0].status,'Болезнь');
run('save',{entity:'products',row:{id:'p',name:'Rice',unit:'kg',minimum:1}});run('stock',{productId:'p',kind:'in',qty:10,price:2,date:d,note:''});run('stock',{productId:'p',kind:'out',qty:3,price:2,date:d,note:''});assert.equal(stockBalance(s,'p'),7);assert.throws(()=>run('stock',{productId:'p',kind:'out',qty:8,price:2,date:d,note:''}),/остаток/);
assert.throws(()=>run('ledger',{type:'payment',childId:'c',amount:-10,date:d,note:'',category:'',method:''}),/сумму/);
run('save',{entity:'staff',row:{id:'st',name:'Teacher',salary:1000000,status:'Работает'}});run('payroll',{month});run('payroll',{month});assert.equal(s.ledger.filter(x=>x.type==='salary').length,1);
console.log('PASS: accounting balance, advance, immutable cancellation, duplicate accrual, capacity, period lock, attendance updates, stock limits, salary duplicates, input validation.');
