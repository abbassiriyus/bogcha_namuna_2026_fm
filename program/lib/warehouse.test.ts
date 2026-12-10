import assert from 'node:assert/strict';
import {test} from 'node:test';
import {demo,empty,productGroup,productGroupKey,productGroupLabel,productGroupList,productStore,stockBalance,today,type Row,type State} from './model.ts';
import {administrator,mayOpen,roleViewer,type Rights} from './roles.ts';
import {AccessDenied,applyAction,visibleState} from './role-state.ts';

let n=0;
const viewer=(rights:Rights)=>roleViewer({id:'r',name:'Role',rights},'Staff');
const run=(state:State,who:ReturnType<typeof viewer>,type:string,payload:Row)=>
  applyAction(state,who,{id:'warehouse-test-'+ ++n,type,payload},'actor','owner@example.invalid');
const admin=administrator();

test('products made before the household warehouse stay in the food warehouse',()=>{
  let s=empty();
  s.products.push({id:'old',name:'Рис',unit:'кг',minimum:1});
  assert.equal(productStore(s.products[0]),'food');
  s=run(s,admin,'save',{entity:'products',row:{id:'old',name:'Рис',unit:'кг',minimum:2}});
  assert.equal(productStore(s.products[0]),'food');
  assert.equal(Object.hasOwn(s.products[0],'store'),false);
});

test('a product keeps the warehouse it was created in',()=>{
  let s=empty();
  s=run(s,admin,'save',{entity:'products',row:{id:'soap1',name:'Мыло',unit:'шт',minimum:1,store:'household'}});
  assert.equal(productStore(s.products[0]),'household');
  s=run(s,admin,'stock',{productId:'soap1',kind:'in',qty:5,price:1000,date:today(),note:'x'});
  // an edit that claims the other warehouse does not move the product or its movements
  s=run(s,admin,'save',{entity:'products',row:{id:'soap1',name:'Мыло жидкое',unit:'шт',minimum:1,store:'food'}});
  assert.equal(productStore(s.products[0]),'household');
  assert.equal(s.products[0].name,'Мыло жидкое');
  assert.equal(stockBalance(s,'soap1'),5);
  assert.throws(()=>run(s,admin,'save',{entity:'products',row:{id:'bad-store',name:'X',unit:'шт',minimum:0,store:'garage'}}),/склад/);
});

test('groups: suggested names in both languages are one group, own groups are kept as written',()=>{
  let s=empty();
  s=run(s,admin,'save',{entity:'products',row:{id:'a1',name:'Порошок',unit:'кг',minimum:1,store:'household',category:'Yuvuvchi vositalar'}});
  s=run(s,admin,'save',{entity:'products',row:{id:'a2',name:'Гель',unit:'л',minimum:1,store:'household',category:'  моющие   средства '}});
  assert.equal(s.products[0].category,'Моющие средства');
  assert.equal(s.products[1].category,'Моющие средства');
  assert.equal(productGroupLabel('Моющие средства','uz'),'Yuvuvchi vositalar');
  s=run(s,admin,'save',{entity:'products',row:{id:'a3',name:'Лампа',unit:'шт',minimum:1,store:'household',category:'Электрика'}});
  s=run(s,admin,'save',{entity:'products',row:{id:'a4',name:'Розетка',unit:'шт',minimum:1,store:'household',category:'электрика'}});
  assert.equal(s.products[3].category,'Электрика');
  assert.ok(productGroupList(s,'household').includes('Электрика'));
  assert.equal(productGroupList(s,'food').includes('Электрика'),false);
  assert.equal(productGroupKey('Электрика'),productGroupKey(' ЭЛЕКТРИКА '));
  // the group can be cleared, and an over-long name is refused
  s=run(s,admin,'save',{entity:'products',row:{id:'a3',name:'Лампа',unit:'шт',minimum:1,category:''}});
  assert.equal(productGroup(s.products[2]),'');
  assert.equal(Object.hasOwn(s.products[2],'category'),false);
  assert.throws(()=>run(s,admin,'save',{entity:'products',row:{id:'long-group',name:'X',unit:'шт',minimum:0,category:'г'.repeat(61)}}),/60/);
});

test('each warehouse has its own right',()=>{
  const s=demo();
  const food=viewer({stock:'edit'}), household=viewer({supplies:'edit'}), reader=viewer({supplies:'view'});
  assert.ok(mayOpen(food,'stock'));assert.equal(mayOpen(food,'supplies'),false);
  assert.ok(mayOpen(household,'supplies'));assert.equal(mayOpen(household,'stock'),false);

  const seenByFood=visibleState(s,food), seenByHousehold=visibleState(s,household);
  assert.deepEqual(seenByFood.products.map(p=>p.id),['p1','p2','p3']);
  assert.deepEqual(seenByHousehold.products.map(p=>p.id),['h1','h2','h3']);
  assert.ok(seenByFood.stock.length&&seenByFood.stock.every(m=>m.productId.startsWith('p')));
  assert.ok(seenByHousehold.stock.length&&seenByHousehold.stock.every(m=>m.productId.startsWith('h')));
  assert.deepEqual(visibleState(s,viewer({stock:'view',supplies:'view'})).products.length,6);

  const move=(productId:string)=>({productId,kind:'out',qty:1,price:0,date:today(),note:'test'});
  assert.equal(stockBalance(run(s,food,'stock',move('p1')),'p1'),17);
  assert.equal(stockBalance(run(s,household,'stock',move('h1')),'h1'),9);
  assert.throws(()=>run(s,food,'stock',move('h1')),AccessDenied);
  assert.throws(()=>run(s,household,'stock',move('p1')),AccessDenied);
  assert.throws(()=>run(s,reader,'stock',move('h1')),AccessDenied);

  // new products go only into the viewer's own warehouse; a foreign product cannot be taken over by its id
  assert.throws(()=>run(s,food,'save',{entity:'products',row:{id:'new-h',name:'Губка',unit:'шт',minimum:1,store:'household'}}),AccessDenied);
  assert.throws(()=>run(s,household,'save',{entity:'products',row:{id:'new-f',name:'Гречка',unit:'кг',minimum:1}}),AccessDenied);
  assert.throws(()=>run(s,food,'save',{entity:'products',row:{id:'h1',name:'Захват',unit:'л',minimum:1}}),AccessDenied);
  assert.throws(()=>run(s,household,'save',{entity:'products',row:{id:'p1',name:'Захват',unit:'кг',minimum:1,store:'household'}}),AccessDenied);
  const added=run(s,household,'save',{entity:'products',row:{id:'new-h',name:'Губка',unit:'шт',minimum:1,store:'household',category:'Моющие средства'}});
  assert.equal(productStore(added.products.find(p=>p.id==='new-h')),'household');
});

test('one product name is used once across both warehouses',()=>{
  let s=empty();
  s=run(s,admin,'save',{entity:'products',row:{id:'pen1',name:'Ruchka',unit:'шт',minimum:1,store:'household'}});
  assert.throws(()=>run(s,admin,'save',{entity:'products',row:{id:'pen2',name:'  ruchka ',unit:'шт',minimum:1,store:'household'}}),/второй раз/);
  assert.throws(()=>run(s,admin,'save',{entity:'products',row:{id:'pen3',name:'RUCHKA',unit:'шт',minimum:1}}),/другом складе/);
  // renaming another product into a taken name is refused too
  s=run(s,admin,'save',{entity:'products',row:{id:'pencil',name:'Qalam',unit:'шт',minimum:1,store:'household'}});
  assert.throws(()=>run(s,admin,'save',{entity:'products',row:{id:'pencil',name:'Ruchka',unit:'шт',minimum:1}}),/второй раз/);
  // the product itself can be saved again, also with another case of its own name
  s=run(s,admin,'save',{entity:'products',row:{id:'pen1',name:'ruchka',unit:'шт',minimum:5}});
  assert.equal(s.products.find(p=>p.id==='pen1')?.minimum,5);
  // a pair made before the check can still be edited under its own name
  s.products.push({id:'old-twin',name:'Ruchka',unit:'шт',minimum:0,store:'household'});
  s=run(s,admin,'save',{entity:'products',row:{id:'old-twin',name:'Ruchka',unit:'шт',minimum:2}});
  assert.equal(s.products.find(p=>p.id==='old-twin')?.minimum,2);
});
