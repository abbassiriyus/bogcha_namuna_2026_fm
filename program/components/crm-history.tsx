'use client';
// The history of a deal as its card shows it (user 25.12: «lid karta bosilganda qayerdan qayerga o'tayotgani, kiruvchi-chiquvchi
// tarix, nimalar gaplashilganini ko'rish kerak»): the way of the deal through the stages, the calls counted by direction, and
// every event as a line of its kind — a stage change says from where to where, a call says who called whom, how long they
// talked and what about (the summary the AI wrote), with the recording one press away.
import {useState} from 'react';
import {ArrowRight,CalendarDays,ClipboardCheck,MessageSquare,Pencil,PhoneIncoming,PhoneMissed,PhoneOutgoing,Play,Sparkles,StickyNote,type LucideIcon} from 'lucide-react';
import {useInterface} from '../lib/language';
import {stageNames,type Entry,type Lead,type Stage} from '../lib/crm-data';
import {historyGroup as group,historyLines,type Kind} from '../lib/crm-history';
import {callText} from '../lib/calls-text';
import {ScoreMark} from './calls';

const icons:Record<Kind,LucideIcon>={stage:ArrowRight,in:PhoneIncoming,out:PhoneOutgoing,missed:PhoneMissed,contact:MessageSquare,visit:CalendarDays,task:ClipboardCheck,edit:Pencil,note:StickyNote};
const tabs=[['','Все'],['stage','Этапы'],['call','Звонки'],['task','Задачи'],['other','Остальное']] as const;

export function LeadHistory({lead,events,stamp,play}:{lead:Lead;/** the deal's events, newest first (as the base keeps them) */events:Entry[];stamp:(v:string)=>string;/** opens the recording and the analysis of a call */play:(callId:string)=>void}){
 const {tr}=useInterface(),[tab,setTab]=useState('');
 const lines=historyLines([...events].reverse()),moves=lines.filter(l=>l.kind==='stage'),count=(k:Kind)=>lines.filter(l=>l.kind===k).length;
 const reached=lines.filter(l=>(l.kind==='in'||l.kind==='out')&&l.result==='Связались').length;
 const shown=lines.filter(l=>!tab||group(l)===tab).reverse();
 // a day written as the base keeps it (a visit's «2026-12-26 10:00») is shown as people write it
 const words=(note?:string)=>note?note.split(' · ').map(p=>callText(tr,p)).join(' · ').replace(/\b(\d{4})-(\d\d)-(\d\d)\b/g,'$3.$2.$1'):'';
 const label=(s?:Stage)=>s?<span className={'crm-stage-label st-'+s}>{tr(stageNames[s])}</span>:null;
 return <div className="lh">
  <h3>{tr('Путь заявки')}</h3>
  <ol className="lh-path">{moves.map((m,i)=><li key={m.e.id} className={i===moves.length-1&&m.e.to===lead.stage?'now':''}>{i>0&&<ArrowRight size={15}/>}<span>{label(m.e.to)}<time>{stamp(m.e.at)}</time></span></li>)}
   {moves[moves.length-1]?.e.to!==lead.stage&&<li className="now">{moves.length>0&&<ArrowRight size={15}/>}<span>{label(lead.stage)}</span></li>}</ol>
  <div className="lh-counts"><span className="in"><PhoneIncoming size={14}/>{tr('Входящие')}: <b>{count('in')}</b></span><span className="out"><PhoneOutgoing size={14}/>{tr('Исходящие')}: <b>{count('out')}</b></span>
   <span className="missed"><PhoneMissed size={14}/>{tr('Пропущенные')}: <b>{count('missed')}</b></span><span><Sparkles size={14}/>{tr('Разговоров')}: <b>{reached}</b></span></div>
  <h3>{tr('История заявки')}</h3>
  <div className="fb-kinds">{tabs.map(([id,name])=>{const n=id?lines.filter(l=>group(l)===id).length:lines.length;return (!id||n>0)&&<button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{tr(name)} · {n}</button>})}</div>
  <ol className="lh-list">{shown.map(l=>{const Icon=icons[l.kind],call=l.kind==='in'||l.kind==='out',talked=l.result==='Связались';
   return <li key={l.e.id} className={'k-'+l.kind+(call&&!talked?' quiet':'')}><i><Icon size={16}/></i><div>
    <p className="lh-top"><b>{tr(l.title)}</b>{l.result&&<span className={'lh-result'+(talked?' ok':'')}>{tr(l.result)}</span>}{l.length&&<span>{callText(tr,l.length)}</span>}<ScoreMark score={l.e.score}/><time>{stamp(l.e.at)}</time></p>
    {l.kind==='stage'&&<p className="lh-move">{l.from&&<>{label(l.from)}<ArrowRight size={15}/></>}{label(l.e.to)}</p>}
    {l.talk&&<p className="lh-talk"><b>{tr(call?'О чём говорили':'Что записано')}:</b> {l.talk}</p>}
    {call&&talked&&!l.talk&&l.e.callId&&<p className="lh-wait">{tr(l.e.reviewed?'Разговора почти нет':'Разговор ещё не разобран')}</p>}
    {l.note&&<p className="lh-note">{words(l.note)}</p>}
    <p className="lh-foot"><small>{tr(l.e.actor)}</small>{l.e.callId&&talked&&<button className="textbtn" onClick={()=>play(l.e.callId!)}><Play size={13}/>{tr('Запись и разбор')}</button>}</p>
   </div></li>})}</ol>
  {!shown.length&&<p className="call-muted">{tr('Событий нет')}</p>}
 </div>;
}
