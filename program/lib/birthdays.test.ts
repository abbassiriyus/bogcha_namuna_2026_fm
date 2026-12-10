import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empty} from './model.ts';
import {nextBirthday,upcomingBirthdays} from './birthdays.ts';

test('birthdays in the next 3 days, today first; year end and 29 February',()=>{
  const s=empty();
  s.children.push(
    {id:'a',name:'Ali',birth:'2023-12-10',status:'Посещает'},
    {id:'b',name:'Vali',birth:'2022-12-13',status:'Посещает'},
    {id:'c',name:'Soli',birth:'2022-12-14',status:'Посещает'},
    {id:'d',name:'Gone',birth:'2022-12-11',status:'Выбыл'});
  s.staff.push({id:'s',name:'Malika',birth:'1990-12-12',status:'Работает'},{id:'t',name:'Old',birth:'1990-12-11',status:'Не работает'},{id:'u',name:'NoDate',status:'Работает'});
  const list=upcomingBirthdays(s,'2026-12-10');
  assert.deepEqual(list.map(b=>[b.row.id,b.kind,b.inDays,b.age]),[['a','child',0,3],['s','staff',2,36],['b','child',3,4]]);
  assert.deepEqual(nextBirthday('2020-01-02','2026-12-31'),{date:'2027-01-02',inDays:2,age:7});
  assert.deepEqual(nextBirthday('2020-02-29','2027-02-26'),{date:'2027-02-28',inDays:2,age:7});
});
