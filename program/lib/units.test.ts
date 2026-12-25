import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty,lastInPrice,stockBalance,today,type Row,type State} from './model.ts';
import {administrator} from './roles.ts';
import {applyAction} from './role-state.ts';
import {amountText,convert,moveAmountText,moveSum,movementOf,packsText,unitChoices} from './units.ts';

let n=0;
const admin=administrator();
const run=(state:State,type:string,payload:Row)=>applyAction(state,admin,{id:'units-test-'+ ++n,type,payload},'actor','owner@example.invalid');
const butter={id:'b1',name:'Масло сливочное',unit:'кг',minimum:0,pack:0.3,packName:'пачка'};

test('units meet only inside their kind',()=>{
  assert.equal(convert(300,'г','кг'),0.3);
  assert.equal(convert(1.5,'л','мл'),1500);
  assert.equal(convert(2,'шт','шт'),2);
  assert.equal(convert(300,'г','шт'),undefined);
  assert.equal(convert(1,'л','кг'),undefined);
});

test('a product with packs is typed in packs, its unit or grams',()=>{
  const choices=unitChoices(butter);
  assert.deepEqual(choices.map(c=>c.key),['pack','base','small']);
  assert.equal(choices[0].label,'пачка (300 г)');
  assert.deepEqual(unitChoices({unit:'шт'}).map(c=>c.key),['base']);
  assert.equal(amountText(butter,0.3),'300 г');
  assert.equal(amountText(butter,1.25),'1,25 кг');
  assert.equal(packsText(butter,0.6),'2 пачка');
  assert.equal(packsText(butter,18.55),'≈ 61,8 пачка');
});

test('a pack of butter at 16 000 stays 16 000, a write-off in grams is valued at the receipt price',()=>{
  let s=empty();
  s=run(s,'save',{entity:'products',row:butter});
  assert.equal(s.products[0].pack,0.3);
  const bought=movementOf(s.products[0],3,'pack',16000);
  assert.equal(bought.qty,0.9);
  assert.equal(bought.sum,48000);
  s=run(s,'stock',{productId:'b1',kind:'in',date:today(),note:'Чек',...bought});
  assert.equal(stockBalance(s,'b1'),0.9);
  assert.equal(moveSum(s.stock[0]),48000);
  assert.equal(moveAmountText(s.products[0],s.stock[0]),'3 пачка × 300 г');
  // 50 г out at the exact price of the receipt: 50 / 300 of 16 000
  const used=movementOf(s.products[0],50,'small',Math.round(lastInPrice(s,'b1')*0.001),lastInPrice(s,'b1'));
  s=run(s,'stock',{productId:'b1',kind:'out',date:today(),note:'Завтрак',...used});
  assert.equal(used.sum,2667);
  assert.equal(stockBalance(s,'b1'),0.85);
  assert.equal(moveAmountText(s.products[0],s.stock[1]),'50 г');
  // ten more write-offs of 85 г leave exactly zero, not 1e-16, and the last one is not refused
  for(let i=0;i<10;i++)s=run(s,'stock',{productId:'b1',kind:'out',date:today(),note:'x',...movementOf(s.products[0],85,'small',0)});
  assert.equal(stockBalance(s,'b1'),0);
  assert.throws(()=>run(s,'stock',{productId:'b1',kind:'out',date:today(),note:'x',...movementOf(s.products[0],1,'small',0)}),/остаток/);
});

test('a sum that does not agree with quantity × price is refused, old movements without a sum still count',()=>{
  let s=empty();
  s=run(s,'save',{entity:'products',row:butter});
  assert.throws(()=>run(s,'stock',{productId:'b1',kind:'in',date:today(),note:'x',qty:0.3,price:53333.33,sum:20000}),/сумму/);
  assert.throws(()=>run(s,'stock',{productId:'b1',kind:'in',date:today(),note:'x',qty:0.3,price:53333.33,sum:16000,entered:{qty:2,key:'pack',factor:0.3}}),/количество/);
  assert.equal(moveSum({qty:2,price:67790}),135580);
});

test('a product saved without a pack loses an old one, a bad pack is refused',()=>{
  let s=empty();
  s=run(s,'save',{entity:'products',row:butter});
  s=run(s,'save',{entity:'products',row:{...butter,pack:0}});
  assert.equal(Object.hasOwn(s.products[0],'pack'),false);
  assert.equal(Object.hasOwn(s.products[0],'packName'),false);
  assert.throws(()=>run(s,'save',{entity:'products',row:{...butter,pack:-1}}),/упаковки/);
});
