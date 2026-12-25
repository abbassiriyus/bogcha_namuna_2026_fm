// A deal's history read into lines of a kind: a stage change (from where to where), a telephone call (who called whom,
// the result, the length, what was said — the AI's summary), a contact written by hand, a visit, a task, an edit, a note.
import type {Entry,Stage} from './crm-data.ts';

export type Kind='stage'|'in'|'out'|'missed'|'contact'|'visit'|'task'|'edit'|'note';
export type Line={e:Entry;kind:Kind;title:string;from?:Stage;result?:string;length?:string;talk?:string;note?:string};
// a call written by hand («Записать контакт») stands with the telephone's calls, though its direction is not known
export const historyGroup=(l:Line)=>l.kind==='stage'?'stage':l.kind==='in'||l.kind==='out'||l.kind==='missed'||l.kind==='contact'&&l.e.label==='Звонок'?'call':l.kind==='task'?'task':'other';

/** The events of a deal, oldest first, read into lines: what kind each is and what it says. */
export function historyLines(events:Entry[]):Line[]{
 let stage:Stage|undefined;
 return events.map(e=>{
  const parts=e.note?e.note.split(' · '):[];
  if(e.to){const from=e.from??stage;stage=e.to;return {e,kind:'stage' as Kind,title:e.label==='Новая заявка'?'Новая заявка':'Смена этапа',from,note:e.note};}
  if(e.label==='Пропущенный звонок')return {e,kind:'missed' as Kind,title:'Пропущенный звонок',note:e.note};
  const way=parts.find(p=>p==='Входящий звонок'||p==='Исходящий звонок');
  if(way){
   // «Связались · Входящий звонок · 2 мин · what the AI heard» or «Нет ответа · Исходящий звонок»
   const answered=parts[0]==='Связались',rest=parts.slice(parts.indexOf(way)+1),length=answered&&/^(\d+ мин)?( ?\d+ с)?$/.test(rest[0]??'')?rest.shift():undefined;
   return {e,kind:(way==='Входящий звонок'?'in':'out') as Kind,title:way,result:parts[0],length,talk:rest.join(' · ')};
  }
  if(['Звонок','Сообщение','Личная встреча'].includes(e.label))return {e,kind:'contact' as Kind,title:e.label,result:parts[0],talk:parts.slice(1).join(' · ')};
  if(e.visitId)return {e,kind:'visit' as Kind,title:e.label,note:e.note};
  if(e.label.startsWith('Задача'))return {e,kind:'task' as Kind,title:e.label,note:e.note};
  if(e.label==='Карточка изменена'||e.label==='Объединение дублей')return {e,kind:'edit' as Kind,title:e.label,note:e.note};
  return {e,kind:'note' as Kind,title:e.label,note:e.note};
 });
}
