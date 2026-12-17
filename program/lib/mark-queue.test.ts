import test from 'node:test';
import assert from 'node:assert/strict';
import {empty} from './model.ts';
import {markStored,withMarks,type MarkAction} from './mark-queue.ts';

const date='2026-12-14';
const mark=(children:string[],status:string,more={}):MarkAction=>({id:crypto.randomUUID(),type:'attendance',payload:{date,children,status,...more}});
const state=()=>({...empty(),attendance:[{childId:'a',date,status:'Присутствует',arrived:'08:10'},{childId:'t',date,status:'Пробный день'}]}) as ReturnType<typeof empty>;

test('marks that wait are shown together and the received state stays as it was',()=>{
  const base=state(),before=JSON.stringify(base),shown=withMarks(base,[mark(['b'],'Присутствует'),mark(['c'],'Болезнь'),mark(['a'],'Не отмечен')]);
  assert.deepEqual(shown.attendance.map(a=>a.childId+':'+a.status),['t:Пробный день','b:Присутствует','c:Болезнь']);
  assert.equal(JSON.stringify(base),before);
  assert.equal(withMarks(base,[]),base);
});
test('the last mark of a child wins, times stay with a visit, a trial day survives «mark all»',()=>{
  const shown=withMarks(state(),[mark(['b'],'Болезнь'),mark(['b'],'Присутствует'),mark(['a','t'],'Присутствует',{keepTrialDays:true})]);
  assert.equal(shown.attendance.find(a=>a.childId==='b')!.status,'Присутствует');
  assert.equal(shown.attendance.find(a=>a.childId==='a')!.arrived,'08:10');
  assert.equal(shown.attendance.find(a=>a.childId==='t')!.status,'Пробный день');
});
test('arrival marks the child present; a stored mark is recognised',()=>{
  const came:MarkAction={id:'arrival-1',type:'arrival',payload:{date,childId:'b',kind:'arrived',time:'09:00'}},shown=withMarks(state(),[came]);
  assert.deepEqual(shown.attendance.find(a=>a.childId==='b'),{childId:'b',date,status:'Присутствует',arrived:'09:00'});
  assert.equal(markStored(state(),came),false);assert.equal(markStored(shown,came),true);
  assert.equal(markStored(state(),mark(['a'],'Присутствует')),true);assert.equal(markStored(state(),mark(['a'],'Болезнь')),false);
});
