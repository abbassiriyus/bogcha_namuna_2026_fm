import type {Row, State} from './model';

// Attendance marks made faster than the server answers: each waits its turn and is shown at once over the last state received.
// Only the marks themselves are laid over; money is counted by the server and comes with its answer.
export type MarkAction={id:string;type:'attendance'|'arrival';payload:Row};
export const isMark=(type:string)=>type==='attendance'||type==='arrival';

export function withMarks(state:State,waiting:readonly MarkAction[]):State{
  if(!waiting.length)return state;
  let attendance=state.attendance;
  for(const {type,payload:p} of waiting){
    const of=(childId:string)=>attendance.find(a=>a.childId===childId&&a.date===p.date);
    if(type==='attendance')for(const childId of p.children as string[]){
      const prior=of(childId);
      if(p.keepTrialDays&&prior?.status==='Пробный день')continue;
      const times=p.status==='Присутствует'&&prior?.status==='Присутствует'?{...(prior.arrived?{arrived:prior.arrived}:{}),...(prior.left?{left:prior.left}:{})}:{};
      attendance=attendance.filter(a=>a!==prior);
      if(p.status!=='Не отмечен')attendance=[...attendance,{childId,date:p.date,status:p.status,...times}];
    }else{
      const prior=of(p.childId),next:Row={...(prior??{childId:p.childId,date:p.date,status:'Присутствует'})};
      if(p.time)next[p.kind]=p.time;else delete next[p.kind];
      attendance=[...attendance.filter(a=>a!==prior),next as State['attendance'][number]];
    }
  }
  return {...state,attendance};
}

/** Is the mark already in the state the server sent? Then a request whose answer was lost need not be repeated. */
export function markStored(state:State,{type,payload:p}:MarkAction){
  const of=(childId:string)=>state.attendance.find(a=>a.childId===childId&&a.date===p.date);
  if(type==='arrival')return (of(p.childId)?.[p.kind as 'arrived'|'left']??'')===p.time;
  return (p.children as string[]).every(id=>{const mark=of(id);return p.status==='Не отмечен'?!mark:mark?.status===p.status||Boolean(p.keepTrialDays)&&mark?.status==='Пробный день';});
}
