'use client';
// The AI adviser of the kindergarten's head. Two ways to talk about the kindergarten's numbers, the forecast and the
// overall state: a small face that listens and answers by voice, and a written chat. Both keep one conversation.
// The answers come from the calls service (/api/calls/advisor): Gemini reads the totals and every child, worker and request under
// a code — no names leave the server; the service puts the names back into the answer. «Разбор ребёнка» asks about one child.
// Asked to remove a child from the base (24.12, the owner), the AI never removes: it names the child, this window asks «Вы
// действительно хотите удалить…?» with the child's name, and only «Да» here (or the owner's «ha» to that same question) removes it
// through the page — the same owner-only action as the card's button.
import {useCallback,useEffect,useRef,useState} from 'react';
import {Keyboard,Mic,MicOff,Send,Square,Volume2,VolumeX,X} from 'lucide-react';
import {useInterface} from '../lib/language';
import {askMic,micHelp,micState,openMic,type MicState} from '../lib/mic';

type Turn={role:'user'|'model';text:string};
type Mood='idle'|'listen'|'think'|'speak';
const QUICK=['Полный диагноз сада','Кто из детей требует внимания?','Прогноз на этот месяц','Как посещаемость?','Что с долгами?','Как идут продажи?'];

type Removal={id:string;name:string;confirmed?:boolean};
async function post(path:string,body:unknown):Promise<{answer?:string;heard?:string;audio?:string;remove?:Removal}>{
 let r:Response;
 try{r=await fetch('/api/calls/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})}catch{throw new Error('Нет связи с сервером')}
 const j=await r.json().catch(()=>({})) as {error?:string;answer?:string;heard?:string;audio?:string;remove?:Removal};
 if(!r.ok)throw new Error(j.error||'Советник сейчас недоступен');
 return j;
}
/** A recording of the microphone → a small WAV (16 kHz, mono), base64. */
async function wavOf(blob:Blob):Promise<string>{
 const Ctx=window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext,ctx=new Ctx();
 const src=await ctx.decodeAudioData(await blob.arrayBuffer());void ctx.close();
 const rate=16000,off=new OfflineAudioContext(1,Math.max(1,Math.ceil(src.duration*rate)),rate),node=off.createBufferSource();
 node.buffer=src;node.connect(off.destination);node.start();
 const pcm=(await off.startRendering()).getChannelData(0),out=new DataView(new ArrayBuffer(44+pcm.length*2)),put=(at:number,s:string)=>{for(let i=0;i<s.length;i++)out.setUint8(at+i,s.charCodeAt(i))};
 put(0,'RIFF');out.setUint32(4,36+pcm.length*2,true);put(8,'WAVEfmt ');out.setUint32(16,16,true);out.setUint16(20,1,true);out.setUint16(22,1,true);out.setUint32(24,rate,true);out.setUint32(28,rate*2,true);out.setUint16(32,2,true);out.setUint16(34,16,true);put(36,'data');out.setUint32(40,pcm.length*2,true);
 for(let i=0;i<pcm.length;i++)out.setInt16(44+i*2,Math.max(-1,Math.min(1,pcm[i]))*32767,true);
 const bytes=new Uint8Array(out.buffer);let bin='';for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(bin);
}

/** The face: a calm glowing sphere with eyes and a mouth; it looks up while thinking, its mouth follows the voice. */
export function Face({mood,level=0,size=120}:{mood:Mood;level?:number;size?:number}){
 const open=mood==='speak'?2+Math.min(1,level*2.2)*9:0;
 return <svg className={'ai-face '+mood} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
  <defs><radialGradient id="ai-head" cx="36%" cy="30%" r="78%"><stop offset="0" stopColor="#4fc3e8"/><stop offset=".45" stopColor="#2456c9"/><stop offset="1" stopColor="#131f58"/></radialGradient>
   <radialGradient id="ai-shine" cx="34%" cy="24%" r="40%"><stop offset="0" stopColor="#fff" stopOpacity=".55"/><stop offset="1" stopColor="#fff" stopOpacity="0"/></radialGradient></defs>
  <circle className="ai-mist m1" cx="38" cy="44" r="34" fill="#00a3d3"/><circle className="ai-mist m2" cx="84" cy="52" r="30" fill="#7a5ce0"/><circle className="ai-mist m3" cx="60" cy="86" r="28" fill="#00a658"/>
  <circle className="ai-ring" cx="60" cy="60" r={46+(mood==='listen'?Math.min(1,level*3)*8:0)} fill="none" stroke="#4fc3e8" strokeWidth="2"/>
  <circle cx="60" cy="60" r="42" fill="url(#ai-head)"/><circle cx="60" cy="60" r="42" fill="url(#ai-shine)"/>
  <g className="ai-eyes"><rect x="43" y="47" width="7" height="14" rx="3.5" fill="#fff"/><rect x="70" y="47" width="7" height="14" rx="3.5" fill="#fff"/></g>
  {mood==='speak'?<ellipse cx="60" cy="79" rx="7.5" ry={open} fill="#fff" opacity=".95"/>:mood==='think'?<path d="M54 79h12" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" fill="none"/>:<path d="M52 77q8 6 16 0" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" fill="none"/>}
 </svg>;
}

export function Advisor({kids=[],onRemove,about}:{kids?:{id:string;name:string;group:string}[];onRemove?:(id:string)=>Promise<string>;about?:(id:string)=>string}){
 const {tr,language}=useInterface();
 const [open,setOpen]=useState(false),[mode,setMode]=useState<'face'|'chat'>('face'),[turns,setTurns]=useState<Turn[]>([]),[mood,setMood]=useState<Mood>('idle'),[level,setLevel]=useState(0);
 const [kid,setKid]=useState(''),[text,setText]=useState(''),[error,setError]=useState(''),[aloud,setAloud]=useState(false),[secs,setSecs]=useState(0),[micOk,setMicOk]=useState<MicState>('unknown');
 const [pending,setPending]=useState<Removal|null>(null),[removing,setRemoving]=useState(false),fresh=useRef(false),pend=useRef<Removal|null>(null);
 pend.current=pending;
 const rec=useRef<{stop:()=>void}|null>(null),player=useRef<HTMLAudioElement|null>(null),meter=useRef<{stop:()=>void}|null>(null),list=useRef<HTMLDivElement>(null),live=useRef(true),all=useRef<Turn[]>([]);
 all.current=turns;
 useEffect(()=>{live.current=true;return ()=>{live.current=false;rec.current?.stop();meter.current?.stop();player.current?.pause()}},[]);
 // the microphone: on the voice side the browser is asked for it at once; a refused one is explained, never left silent
 useEffect(()=>{if(!open)return;let on=true;void micState().then(async st=>{if(!on)return;setMicOk(st);if(st==='prompt'&&mode==='face'){const next=await askMic();if(on)setMicOk(next)}});return ()=>{on=false}},[open,mode]);
 const recheck=async()=>{setError('');setMicOk(await askMic())};
 useEffect(()=>{list.current?.scrollTo({top:list.current.scrollHeight})},[turns,mode,mood,open]);

 // the loudness of a sound, for the ring (listening) and the mouth (speaking)
 const watch=(make:(ctx:AudioContext)=>AudioNode,play:boolean)=>{meter.current?.stop();try{
  const Ctx=window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext,ctx=new Ctx(),an=ctx.createAnalyser();an.fftSize=256;
  const node=make(ctx);node.connect(an);if(play)an.connect(ctx.destination);
  const data=new Uint8Array(an.fftSize);let on=true;
  const tick=()=>{if(!on)return;an.getByteTimeDomainData(data);let s=0;for(const v of data)s+=(v-128)*(v-128);setLevel(Math.sqrt(s/data.length)/64);requestAnimationFrame(tick)};tick();
  meter.current={stop:()=>{on=false;setLevel(0);void ctx.close().catch(()=>{})}};
 }catch{}};
 const hush=useCallback(()=>{player.current?.pause();player.current=null;meter.current?.stop();meter.current=null},[]);
 const say=useCallback(async(answer:string)=>{
  try{const r=await post('advisor/say',{text:answer,lang:language});if(!live.current||!r.audio)return;
   hush();const a=new Audio('data:audio/wav;base64,'+r.audio);player.current=a;setMood('speak');
   watch(ctx=>ctx.createMediaElementSource(a),true);
   a.onended=a.onerror=()=>{if(player.current===a){hush();setMood('idle')}};
   await a.play();
  }catch{if(live.current)setMood('idle')}
 },[language,hush]);
 const ask=useCallback(async(question:string,audio?:string)=>{
  hush();setError('');const voice=mode==='face';
  const before=question?[...all.current,{role:'user' as const,text:question}]:all.current;
  if(question)setTurns(before);setMood('think');
  try{
   const r=await post('advisor',{lang:language,voice,turns:before,audio,fresh:fresh.current});if(!live.current)return;fresh.current=false;
   const next=[...before,...(audio?[{role:'user' as const,text:r.heard||'🎤'}]:[]),{role:'model' as const,text:r.answer??''}];setTurns(next);
   // the owner said «ha» to the question already on the screen about this same child: removed; else the question is (re)asked
   if(r.remove&&onRemove){if(r.remove.confirmed&&pend.current?.id===r.remove.id){setMood('idle');await removeRef.current(pend.current,next);return;}setPending({id:r.remove.id,name:r.remove.name});}
   else if(!r.remove)setPending(null);
   if(voice||aloud)await say(r.answer??'');else setMood('idle');
  }catch(e){if(live.current){setError((e as Error).message);setMood('idle')}}
 },[mode,language,aloud,say,hush]);

 // the removal itself, after «Да»: the page removes the card (owner only, money taken blocks it) and the result is said in the talk
 async function removeNow(p:Removal,base=all.current){
  if(!onRemove||removing)return;setRemoving(true);
  try{const err=await onRemove(p.id);if(!live.current)return;fresh.current=true;
   const text=err||'«'+p.name+'» '+tr('удалён из базы.');setTurns([...base,{role:'model',text}]);setPending(null);
   if(mode==='face'||aloud)void say(text);
  }finally{if(live.current)setRemoving(false)}
 }
 const removeRef=useRef(removeNow);removeRef.current=removeNow;
 const listen=async()=>{
  hush();setError('');
  const got=await openMic();
  if('state' in got){setMicOk(got.state);setMood('idle');return}
  setMicOk('granted');
  try{
   const stream=got.stream,mr=new MediaRecorder(stream),parts:Blob[]=[];
   const started=Date.now(),clock=setInterval(()=>{const s=Math.round((Date.now()-started)/1000);setSecs(s);if(s>=60)mr.stop()},500);
   mr.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
   mr.onstop=async()=>{clearInterval(clock);stream.getTracks().forEach(t=>t.stop());meter.current?.stop();rec.current=null;setSecs(0);
    if(!live.current)return;
    if(Date.now()-started<700){setMood('idle');return}
    setMood('think');
    try{await ask('',await wavOf(new Blob(parts,{type:mr.mimeType})))}catch{setError('Не удалось прочитать запись — повторите');setMood('idle')}};
   rec.current={stop:()=>{if(mr.state!=='inactive')mr.stop()}};setMood('listen');watch(ctx=>ctx.createMediaStreamSource(stream),false);mr.start();
  }catch{got.stream.getTracks().forEach(t=>t.stop());setError('Не удалось начать запись — повторите');setMood('idle')}
 };
 const mic=()=>{if(mood==='listen')rec.current?.stop();else if(mood!=='think')void listen()};
 const send=()=>{const q=text.trim();if(!q||mood==='think'||mood==='listen')return;setText('');void ask(q)};
 const close=()=>{rec.current?.stop();hush();setMood('idle');setOpen(false)};
 const micBad=micOk==='denied'||micOk==='none'||micOk==='busy'||micOk==='insecure';
 const busy=mood==='think'||mood==='listen',last=[...turns].reverse().find(t=>t.role==='model'),asked=[...turns].reverse().find(t=>t.role==='user');
 const status=mood==='listen'?tr('Слушаю…')+' '+secs+' '+tr('сек.'):mood==='think'?tr('Думаю…'):mood==='speak'?tr('Говорю…'):tr('Нажмите на микрофон и спросите');

 if(!open)return <button className="ai-launch" onClick={()=>setOpen(true)} title={tr('AI-советник')} aria-label={tr('AI-советник')}><Face mood="idle" size={46}/></button>;
 return <section className={'ai-panel '+mode} role="dialog" aria-label={tr('AI-советник')}>
  <header><Face mood={mode==='chat'?mood:'idle'} level={level} size={34}/><div><strong>{tr('AI-советник')}</strong><small>{tr('цифры сада, прогноз, общая картина')}</small></div>
   <div className="ai-modes" role="tablist"><button role="tab" aria-selected={mode==='face'} onClick={()=>setMode('face')} title={tr('Голосом')}><Mic size={15}/>{tr('Голос')}</button><button role="tab" aria-selected={mode==='chat'} onClick={()=>{setMode('chat');rec.current?.stop()}} title={tr('Перепиской')}><Keyboard size={15}/>{tr('Чат')}</button></div>
   <button className="iconbtn" onClick={close} aria-label={tr('Закрыть')}><X size={17}/></button></header>
  {kids.length>0&&<form className="ai-kid" onSubmit={e=>{e.preventDefault();const k=kids.find(x=>x.name===kid.trim());if(!k||busy)return;setKid('');void ask(tr('Подробный разбор ребёнка')+': '+k.name)}}>
   <input list="ai-kids" value={kid} onChange={e=>setKid(e.target.value)} placeholder={tr('Разбор ребёнка — начните писать имя')} aria-label={tr('Разбор ребёнка')}/>
   <datalist id="ai-kids">{kids.map(k=><option key={k.id} value={k.name}>{k.group}</option>)}</datalist>
   <button type="submit" disabled={busy||!kids.some(x=>x.name===kid.trim())}>{tr('Разобрать')}</button></form>}
  {mode==='face'?<div className="ai-stage">
   <Face mood={mood} level={level} size={148}/>
   <p className="ai-status" aria-live="polite">{status}</p>
   <div className="ai-caption">{asked&&<p className="q">{asked.text}</p>}{last?<p>{last.text}</p>:<p className="hello">{tr('Здравствуйте! Я знаю сегодняшние цифры сада. Спросите о деньгах, посещаемости, продажах — или попросите полный диагноз.')}</p>}</div>
   {!turns.length&&<div className="ai-quick">{QUICK.slice(0,3).map(q=><button key={q} disabled={busy} onClick={()=>void ask(tr(q))}>{tr(q)}</button>)}</div>}
   <button className={'ai-mic'+(mood==='listen'?' on':'')} disabled={mood==='think'} onClick={mood==='speak'?()=>{hush();setMood('idle')}:mic} aria-label={tr(mood==='listen'?'Остановить запись':mood==='speak'?'Остановить ответ':'Говорить')}>{mood==='listen'||mood==='speak'?<Square size={22}/>:<Mic size={26}/>}</button>
  </div>:<>
   <div className="ai-list" ref={list}>
    {!turns.length&&<><p className="ai-msg model">{tr('Здравствуйте! Я знаю сегодняшние цифры сада. Спросите о деньгах, посещаемости, продажах — или попросите полный диагноз.')}</p><div className="ai-quick">{QUICK.map(q=><button key={q} disabled={busy} onClick={()=>void ask(tr(q))}>{tr(q)}</button>)}</div></>}
    {turns.map((t,i)=><p key={i} className={'ai-msg '+t.role}>{t.text}</p>)}
    {mood==='think'&&<p className="ai-msg model wait"><i/><i/><i/></p>}</div>
   <div className="ai-write"><button className="iconbtn" onClick={()=>{if(aloud)hush();setAloud(!aloud)}} aria-pressed={aloud} title={tr(aloud?'Ответы вслух: включено':'Ответы вслух: выключено')} aria-label={tr('Читать ответы вслух')}>{aloud?<Volume2 size={17}/>:<VolumeX size={17}/>}</button>
    <textarea rows={1} value={text} placeholder={tr(mood==='listen'?'Слушаю…':'Спросите о саде…')} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}}}/>
    <button className={'iconbtn'+(mood==='listen'?' rec':'')} disabled={mood==='think'} onClick={mic} aria-label={tr(mood==='listen'?'Остановить запись':'Говорить')}>{mood==='listen'?<Square size={16}/>:<Mic size={17}/>}</button>
    <button className="primary ai-send" disabled={busy||!text.trim()} onClick={send} aria-label={tr('Отправить')}><Send size={16}/></button></div></>}
  {(micBad||(micOk==='prompt'&&mode==='face'))&&<div className={'ai-micask'+(micBad?' bad':'')} role="alert"><MicOff size={18}/><p>{(micOk==='denied'||micOk==='prompt')&&<strong>{tr('Разрешите доступ к микрофону')}</strong>}{tr(micHelp(micOk))}</p><button onClick={()=>void recheck()}>{tr(micBad?'Проверить снова':'Разрешить микрофон')}</button></div>}
  {pending&&<div className="ai-confirm" role="alertdialog" aria-label={tr('Удаление ребёнка')}>
   <p>{tr('Вы действительно хотите удалить этого ребёнка из базы?')}<strong>{pending.name}</strong>{about&&<em>{about(pending.id)}</em>}<small>{tr('Карточка, начисления, отметки посещаемости и осмотры ребёнка будут удалены. Запись останется в журнале изменений.')}</small></p>
   <div><button className="danger" disabled={removing||busy} onClick={()=>void removeNow(pending)}>{tr(removing?'Удаляем…':'Да, удалить')}</button><button disabled={removing} onClick={()=>setPending(null)}>{tr('Нет')}</button></div></div>}
  {error&&<p className="ai-error" role="alert">{tr(error)}</p>}
  <p className="ai-foot">{tr('Отвечает Gemini по данным сада: дети и сотрудники уходят к нему под кодами, имена подставляются здесь.')}</p>
 </section>;
}
