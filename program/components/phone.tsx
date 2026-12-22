'use client';
// The web phone: a small window that can be moved anywhere on the screen. It shows whether the employee is on the line
// (signed in at the station with his own extension), rings on an incoming call and lets him talk from the browser.
// The sign-in comes from the calls service (/api/calls/phone) — only the employee's own extension.
import {useCallback,useEffect,useRef,useState} from 'react';
import {ChevronDown,ChevronUp,Delete,ExternalLink,GripVertical,Mic,MicOff,Phone as PhoneIcon,PhoneCall,PhoneIncoming,PhoneOff} from 'lucide-react';
import {useInterface} from '../lib/language';
import type {State} from '../lib/model';
import {normalizePhone} from '../lib/crm-data';
import {VertoClient,type VertoCall} from '../lib/verto';
import {askMic,micHelp,micState,type MicState} from '../lib/mic';

type Info={off?:string;ws?:string;login?:string;password?:string;ext?:string;name?:string;online?:{name:string;ext:string;state:string}[]};
type Line='off'|'connecting'|'online'|'error';
type Talk={call:VertoCall;dir:'in'|'out';number:string;phase:'ring'|'dial'|'talk';since:number};
const KEYS=['1','2','3','4','5','6','7','8','9','*','0','#'];
const dial=(v:string)=>{const d=v.replace(/\D/g,'');return d.length===12&&d.startsWith('998')?d.slice(3):d};
const clock=(sec:number)=>String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
const read=(k:string)=>{try{return localStorage.getItem(k)}catch{return null}},write=(k:string,v:string)=>{try{localStorage.setItem(k,v)}catch{}};
async function ask(path:string,body?:unknown):Promise<Info>{
 const r=await fetch('/api/calls/'+path,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const j=await r.json().catch(()=>({})) as Info&{error?:string};
 if(!r.ok)throw new Error(j.error||'Нет связи с сервером');
 return j;
}

export function PhoneWindow({s,openLead,onlyCalls=false}:{s:State;openLead?:(id:string)=>void;/** outside CRM: the window shows only while a call rings or goes on */onlyCalls?:boolean}){
 const {tr}=useInterface();
 const [info,setInfo]=useState<Info|null>(null),[want,setWant]=useState(()=>read('namuna-phone-on')!=='0'),[line,setLine]=useState<Line>('off'),[why,setWhy]=useState('');
 const [open,setOpen]=useState(()=>read('namuna-phone-open')==='1'),[number,setNumber]=useState(''),[talk,setTalk]=useState<Talk|null>(null),[muted,setMuted]=useState(false),[now,setNow]=useState(0),[note,setNote]=useState('');
 const [pos,setPos]=useState<{x:number;y:number}|null>(()=>{try{const p=JSON.parse(read('namuna-phone-pos')||'null');return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?p:null}catch{return null}});
 const client=useRef<VertoClient|null>(null),audio=useRef<HTMLAudioElement>(null),box=useRef<HTMLDivElement>(null),ring=useRef<{stop:()=>void}|null>(null),busy=useRef(false);
 const [micOk,setMicOk]=useState<MicState>('unknown');
 busy.current=!!talk;
 // on the line means ready to talk: the microphone is asked for when the phone comes on, not in the middle of a ring
 useEffect(()=>{if(!info?.ws||!want)return;let on=true;void micState().then(async st=>{if(!on)return;setMicOk(st);if(st==='prompt'){const next=await askMic();if(on)setMicOk(next)}});return ()=>{on=false}},[info?.ws,want]);

 // the sign-in of the employee's extension; asked again every minute while the phone is not connected
 const load=useCallback(()=>{ask('phone').then(setInfo).catch(e=>setInfo({off:(e as Error).message}))},[]);
 useEffect(()=>{load()},[load]);
 useEffect(()=>{if(!info||info.ws)return;const t=setInterval(load,60_000);return ()=>clearInterval(t)},[info,load]);

 const who=useCallback((num:string)=>{const n=normalizePhone(num);if(!n)return null;return (s.crm?.leads??[]).find(l=>!l.mergedInto&&normalizePhone(l.phone)===n)??null},[s.crm]);
 const quiet=()=>{ring.current?.stop();ring.current=null};
 const beep=()=>{quiet();try{
  const Ctx=window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext,ctx=new Ctx(),gain=ctx.createGain();gain.gain.value=0;gain.connect(ctx.destination);
  const osc=ctx.createOscillator();osc.frequency.value=440;osc.connect(gain);osc.start();
  const t=setInterval(()=>{const at=ctx.currentTime;gain.gain.setValueAtTime(.12,at);gain.gain.setValueAtTime(0,at+.9)},2000);
  gain.gain.setValueAtTime(.12,ctx.currentTime);gain.gain.setValueAtTime(0,ctx.currentTime+.9);
  ring.current={stop:()=>{clearInterval(t);try{osc.stop();void ctx.close()}catch{}}};
 }catch{}};
 const attach=useCallback((c:VertoCall)=>{const play=()=>{const stream=new MediaStream();c.pc.getReceivers().forEach(r=>r.track&&stream.addTrack(r.track));if(audio.current){audio.current.srcObject=stream;void audio.current.play().catch(()=>{})}};c.pc.addEventListener('track',play);play()},[]);
 const follow=useCallback((c:VertoCall,dir:'in'|'out',num:string)=>{
  setMuted(false);setNote('');setTalk({call:c,dir,number:num,phase:dir==='in'?'ring':'dial',since:0});setOpen(true);
  c.on('accepted',()=>{quiet();attach(c);setTalk(t=>t&&t.call===c?{...t,phase:'talk',since:Date.now()}:t)});
  c.on('ended',(cause:unknown)=>{quiet();setTalk(t=>t&&t.call===c?null:t);const text=String(cause||'');if(text&&!/NORMAL_CLEARING|ORIGINATOR_CANCEL/.test(text))setNote(/USER_BUSY/.test(text)?'Занято':/NO_ANSWER|NO_USER_RESPONSE/.test(text)?'Не отвечает':/Permission|NotAllowed|NotFound/i.test(text)?micHelp(/NotFound/i.test(text)?'none':'denied'):text)});
 },[attach]);

 // on the line: signed in at the station while the switch is on
 useEffect(()=>{
  if(!info?.ws||!info.login||!info.password||!want){setLine('off');return}
  const c=new VertoClient(info.ws,info.login,info.password,info.ext??'',info.name??'');client.current=c;setLine('connecting');setWhy('');
  c.on('state',(st:unknown,msg:unknown)=>{setLine(st==='online'?'online':st==='error'?'error':'connecting');setWhy(st==='error'?String(msg??''):'')});
  c.on('invite',(x:unknown)=>{const call=x as VertoCall;if(busy.current){call.hangup('USER_BUSY');return}beep();follow(call,'in',call.number)});
  c.start();
  return ()=>{quiet();c.stop();client.current=null;setTalk(null)};
 },[info?.ws,info?.login,info?.password,info?.ext,info?.name,want,follow]);

 // the others see who is on the line
 const state=line==='online'?(talk?'talk':'online'):'';
 useEffect(()=>{if(!info?.ws)return;const tell=()=>{ask('phone/state',{state}).then(r=>setInfo(i=>i?{...i,online:r.online}:i)).catch(()=>{})};tell();const t=setInterval(tell,30_000);return ()=>clearInterval(t)},[info?.ws,state]);
 useEffect(()=>()=>{void fetch('/api/calls/phone/state',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:'{"state":""}'}).catch(()=>{})},[]);
 useEffect(()=>{if(talk?.phase!=='talk')return;const t=setInterval(()=>setNow(Date.now()),1000);setNow(Date.now());return ()=>clearInterval(t)},[talk?.phase]);

 const call=useCallback((raw:string)=>{const num=dial(raw);if(num.length<3||!client.current||line!=='online'||busy.current)return false;follow(client.current.call(num),'out',raw);setNumber('');return true},[line,follow]);
 // a telephone link anywhere in the program calls through this window while it is on the line
 useEffect(()=>{if(line!=='online')return;const click=(e:MouseEvent)=>{const a=(e.target as HTMLElement).closest?.('a[href^="tel:"]');if(a&&call(decodeURIComponent(a.getAttribute('href')!.slice(4))))e.preventDefault()};document.addEventListener('click',click);return ()=>document.removeEventListener('click',click)},[line,call]);

 // moved by its handle; stays inside the screen
 const fit=useCallback((p:{x:number;y:number})=>{const w=box.current?.offsetWidth??260,h=box.current?.offsetHeight??60;return {x:Math.max(6,Math.min(window.innerWidth-w-6,p.x)),y:Math.max(6,Math.min(window.innerHeight-h-6,p.y))}},[]);
 const grab=(e:React.PointerEvent)=>{if((e.target as HTMLElement).closest('button'))return;const r=box.current!.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;let last={x:r.left,y:r.top};
  const move=(ev:PointerEvent)=>{last=fit({x:ev.clientX-dx,y:ev.clientY-dy});setPos(last);ev.preventDefault()},up=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);write('namuna-phone-pos',JSON.stringify(last))};
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',up)};
 useEffect(()=>{const again=()=>setPos(p=>p&&fit(p));window.addEventListener('resize',again);again();return ()=>window.removeEventListener('resize',again)},[fit,open,talk]);

 if(!info)return null;
 const off=info.off,lead=talk?who(talk.number):null,label=off?tr(off):line==='online'?tr(talk?'Разговор':'На линии'):line==='connecting'?tr('Соединение…'):line==='error'?tr('Нет связи с АТС'):tr('Не на линии');
 const tone=off?'none':line==='online'?(talk?'talk':'on'):line==='connecting'?'wait':line==='error'?'bad':'idle';
 const flip=()=>{const v=!want;setWant(v);write('namuna-phone-on',v?'1':'0')},fold=()=>{const v=!open;setOpen(v);write('namuna-phone-open',v?'1':'0')};
 const others=(info.online??[]).filter(o=>o.ext!==info.ext||!info.ext);
 if(onlyCalls&&!talk)return <audio ref={audio} autoPlay hidden/>;
 return <div ref={box} className={'phone '+tone+(open?' open':'')+(talk?.phase==='ring'?' ringing':'')} style={pos?{left:pos.x,top:pos.y,right:'auto',bottom:'auto'}:undefined} role="region" aria-label={tr('Телефон')}>
  <audio ref={audio} autoPlay/>
  <header onPointerDown={grab} title={tr('Потяните, чтобы переставить окно')}><GripVertical size={14} className="phone-grip"/><i className="phone-dot"/><strong>{tr('Телефон')}{info.ext?' · '+info.ext:''}</strong><span>{label}</span>
   <button className="iconbtn" onClick={fold} aria-label={tr(open?'Свернуть':'Развернуть')} title={tr(open?'Свернуть':'Развернуть')}>{open?<ChevronDown size={16}/>:<ChevronUp size={16}/>}</button></header>
  {talk&&<div className="phone-call"><p className="phone-who">{talk.dir==='in'?<PhoneIncoming size={15}/>:<PhoneCall size={15}/>}<strong>{lead?(lead.name||lead.parent||talk.number):talk.number}</strong></p>
   <p className="phone-sub">{lead?talk.number+' · ':''}{talk.phase==='ring'?tr('входящий звонок'):talk.phase==='dial'?tr('вызов…'):clock(Math.max(0,Math.round((now-talk.since)/1000)))}</p>
   <div className="phone-acts">{talk.phase==='ring'&&<button className="phone-yes" onClick={()=>{quiet();void talk.call.answer().catch(e=>setNote(/Permission|NotAllowed|NotFound/i.test(String(e))?micHelp(/NotFound/i.test(String(e))?'none':'denied'):String((e as Error).message||e)))}}><PhoneIcon size={16}/>{tr('Ответить')}</button>}
    {talk.phase==='talk'&&<button onClick={()=>{talk.call.mute(!muted);setMuted(!muted)}} aria-pressed={muted}>{muted?<MicOff size={16}/>:<Mic size={16}/>}{tr(muted?'Включить микрофон':'Микрофон')}</button>}
    <button className="phone-no" onClick={()=>{quiet();talk.call.hangup(talk.phase==='ring'?'CALL_REJECTED':undefined)}}><PhoneOff size={16}/>{tr(talk.phase==='ring'?'Отклонить':'Завершить')}</button></div>
   {lead&&openLead&&<button className="textbtn" onClick={()=>openLead(lead.id)}><ExternalLink size={13}/>{tr('Открыть сделку')}</button>}
   {talk.phase==='talk'&&open&&<div className="phone-keys small">{KEYS.map(k=><button key={k} onClick={()=>talk.call.dtmf(k)}>{k}</button>)}</div>}</div>}
  {open&&!talk&&<div className="phone-body">
   {off?<p className="phone-note">{tr(off)}</p>:<>
    <label className="phone-switch"><input type="checkbox" checked={want} onChange={flip}/><span>{tr(want?'Я на линии — принимаю звонки':'Не на линии — звонки не принимаю')}</span></label>
    {line==='error'&&why&&<p className="phone-note bad">{tr(why)}</p>}
    {(micOk==='denied'||micOk==='none'||micOk==='busy'||micOk==='insecure'||micOk==='prompt')&&<p className="phone-note bad">{tr(micHelp(micOk))} <button className="textbtn" onClick={()=>void askMic().then(setMicOk)}>{tr(micOk==='prompt'?'Разрешить микрофон':'Проверить снова')}</button></p>}
    <div className="phone-number"><input inputMode="tel" value={number} placeholder={tr('Номер телефона')} aria-label={tr('Номер телефона')} onChange={e=>setNumber(e.target.value.replace(/[^\d+*#() -]/g,''))} onKeyDown={e=>{if(e.key==='Enter')call(number)}}/><button className="iconbtn" onClick={()=>setNumber(n=>n.slice(0,-1))} aria-label={tr('Стереть')}><Delete size={16}/></button></div>
    <div className="phone-keys">{KEYS.map(k=><button key={k} onClick={()=>setNumber(n=>n+k)}>{k}</button>)}</div>
    <button className="phone-yes wide" disabled={line!=='online'||dial(number).length<3} onClick={()=>call(number)}><PhoneIcon size={16}/>{tr('Позвонить')}</button></>}
   {note&&<p className="phone-note bad">{tr(note)}</p>}
   {!!others.length&&<p className="phone-others">{tr('Сейчас на линии')}: {others.map(o=>(tr(o.name)+(o.ext?' ('+o.ext+')':'')+(o.state==='talk'?' — '+tr('разговор'):''))).join(', ')}</p>}</div>}
 </div>;
}

// «Мои звонки»: the employee works at a computer, his own smartphone dials. A click on a telephone number (tel: link)
// asks the calls service to start the call on the smartphone tied to him («m<id>=сотрудник»). On a phone or a tablet
// the link stays a plain link: the smartphone dials it itself, and «Мои звонки» records the call either way.
export function SmartphoneDial(){
 const {tr}=useInterface();
 const [on,setOn]=useState(false),[note,setNote]=useState<{text:string;bad?:boolean}|null>(null);
 useEffect(()=>{let live=true;const load=()=>fetch('/api/calls/dial',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then((j:{on?:boolean})=>{if(live)setOn(!!j.on)}).catch(()=>{});load();const t=setInterval(load,300_000);return ()=>{live=false;clearInterval(t)}},[]);
 useEffect(()=>{
  if(!on)return;
  let hide=0;
  const click=(e:MouseEvent)=>{
   if(e.defaultPrevented||!window.matchMedia('(pointer:fine)').matches)return;
   const a=(e.target as HTMLElement).closest?.('a[href^="tel:"]');
   if(!a)return;
   e.preventDefault();
   const to=decodeURIComponent(a.getAttribute('href')!.slice(4));
   clearTimeout(hide);setNote({text:tr('Набираем на вашем смартфоне')+': '+to+'…'});
   fetch('/api/calls/dial',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({to})})
    .then(async r=>{const j=await r.json().catch(()=>({})) as {error?:string};setNote(r.ok?{text:tr('Смартфон набирает номер — возьмите телефон')+': '+to}:{text:tr(j.error||'Не удалось набрать номер'),bad:true})})
    .catch(()=>setNote({text:tr('Нет связи с сервером'),bad:true}))
    .finally(()=>{hide=window.setTimeout(()=>setNote(null),7000)});
  };
  document.addEventListener('click',click);
  return ()=>{document.removeEventListener('click',click);clearTimeout(hide)};
 },[on,tr]);
 return note?<div className={'toast mzdial'+(note.bad?' bad':'')} role="status"><PhoneCall size={17}/>{note.text}</div>:null;
}
