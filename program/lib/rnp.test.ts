import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ROWS,done,forecast,planFigures,sampleMonth,total} from './rnp.ts';

const row=(key:string)=>ROWS.find(r=>r.key===key)!;

test('the plan counts follow from the typed budget, leads, shares and check',()=>{
 const p=planFigures({budget:1000,leads:200,lq:50,qb:50,bv:80,vw:50,check:2_000_000});
 assert.deepEqual([p.qual,p.booked,p.came,p.won,p.sales],[100,50,40,20,40_000_000]);
 assert.equal(row('cac').get(p,12_800),50);
 assert.equal(row('romi').get(p,12_000),(40_000_000/12_000-1000)/1000*100);
});

test('test month: same figures every time, a funnel that only narrows, nothing after yesterday',()=>{
 const a=sampleMonth('2026-12','2026-12-25'),b=sampleMonth('2026-12','2026-12-25');
 assert.deepEqual(a,b);
 assert.equal(a.dayN,31);assert.equal(a.gone,24);
 for(const bl of a.blocks){
  for(const d of bl.days)assert.ok(d.leads>=d.called&&d.called>=d.qual&&d.qual>=d.booked&&d.booked>=d.came&&d.came>=d.won,bl.id);
  assert.ok(bl.days.slice(24).every(d=>!d.leads&&!d.budget),'today and later are empty');
 }
 assert.ok(total(a.blocks.flatMap(b=>b.days)).leads>100);
 assert.equal(sampleMonth('2027-02','2026-12-25').gone,0);
 assert.equal(sampleMonth('2026-11','2026-12-25').gone,30);
});

test('forecast grows counts with the days gone; done % turns round for prices',()=>{
 const f=forecast({budget:10,leads:10,called:10,qual:5,booked:4,came:3,won:2,sales:100},10,30)!;
 assert.equal(f.leads,30);assert.equal(forecast({budget:0,leads:0,called:0,qual:0,booked:0,came:0,won:0,sales:0},30,30),null);
 assert.equal(done(row('leads'),50,100),50);
 assert.equal(done(row('cac'),20,10),50,'a CAC twice the plan is half done');
 assert.equal(done(row('leads'),5,0),null);
});
