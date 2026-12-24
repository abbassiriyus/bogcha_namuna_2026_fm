'use client';
// «Аудио-аналитика»: the calls of the kindergarten's telephone, their recordings, what the AI heard and how it graded the talk.
// The data comes from the calls service (/api/calls/*), not from the kindergarten's base.
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {AudioLines,Check,PhoneIncoming,PhoneMissed,PhoneOutgoing,RefreshCw,Search,Settings2,TriangleAlert,Upload,UserPlus,Star,ChartNoAxesColumn,Gauge,TrendingUp,Users,type LucideIcon} from 'lucide-react';
import {useInterface} from '../lib/language';
import type {Row,State} from '../lib/model';
import {mayRead,type Viewer} from '../lib/roles';
import {directory,ownerKey,shiftDay} from '../lib/crm-data';
import {SalesDialog} from './crm-forms';
import {CrmMenu,Head,type MenuItem} from './crm-views';
import callsUzbek from '../lib/calls-uz.json';

type Tab='overview'|'analytics'|'demand'|'staff'|'calls'|'missed'|'complaints'|'settings';
const about:Record<Tab,[string,string]>={overview:['Обзор','Звонки за период и то, что требует внимания'],analytics:['Аналитика','Нагрузка по дням и часам, кто звонит и чем заканчивается разговор'],demand:['Спрос','О чём спрашивают родители и чего им не хватает'],staff:['Сотрудники','Оценки разговоров по критериям и по сотрудникам'],
 calls:['Звонки','Все звонки с записью и разбором'],missed:['Пропущенные','Родителю ещё не перезвонили'],complaints:['Жалобы','Разговоры с недовольством родителей'],settings:['Настройки','Станция, ключи и правила разбора']};
// validated for a white surface (dataviz validator): incoming · missed · outgoing
const C={in:'#0091bd',missed:'#e0701a',out:'#6a4ce2'};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

async function api(path:string,init?:RequestInit):Promise<any>{
 let r:Response;
 try{r=await fetch('/api/calls/'+path,{cache:'no-store',...init});}catch{throw new Error('Нет связи с сервером');}
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(d.error||(r.status===502||r.status===503?'Сервис звонков не отвечает':'Ошибка '+r.status));
 return d;
}
const post=(path:string,body:Row)=>api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
function useLoad(path:string|null){
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[n,setN]=useState(0);
 useEffect(()=>{if(!path)return;let live=true;setError('');api(path).then(d=>{if(live)setData(d)}).catch(e=>{if(live){setError((e as Error).message);setData(null)}});return()=>{live=false}},[path,n]);
 return {data,error,reload:useCallback(()=>setN(x=>x+1),[])};
}
const length=(sec:number)=>sec>=3600?Math.floor(sec/3600)+':'+String(Math.floor(sec%3600/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0'):Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
const dayText=(stamp:string)=>stamp.slice(8,10)+'.'+stamp.slice(5,7)+' '+stamp.slice(11,16);
// one name for one thing: the review may write «Transport» where another wrote «Транспорт»
const RU_OF=new Map(Object.entries(callsUzbek as Record<string,string>).map(([ru,uz])=>[uz.toLowerCase(),ru]));
function sameNames(list:Row[]){
 const m=new Map<string,Row>();
 for(const x of list){const name=RU_OF.get(String(x.name).toLowerCase().replace(/[ʻ‘’`]/g,"'"))??x.name,k=name.toLowerCase(),y=m.get(k);if(y){y.n+=x.n;y.quotes=[...y.quotes,...(x.quotes??[])].slice(0,3)}else m.set(k,{...x,name,quotes:[...(x.quotes??[])]})}
 return [...m.values()].sort((a,b)=>b.n-a.n);
}
const scoreTone=(n:number)=>n>=75?'good':n>=50?'mid':'low';
export const ScoreMark=({score}:{score:number|null|undefined})=>typeof score==='number'?<span className={'call-score '+scoreTone(score)}><Star size={12}/>{score}</span>:null;

function useNames(s:State){
 const {tr}=useInterface(),people=directory(s);
 const who=(c:Row)=>c.who?(c.who===ownerKey?tr('Администратор'):tr(people.find(p=>p.id===c.who)?.name??s.staff.find(x=>x.id===c.who)?.name??'—')):c.ext?tr('Внутр.')+' '+c.ext:'—';
 const client=(c:Row)=>{const l=c.lead&&s.crm?.leads.find(x=>x.id===c.lead),k=c.child&&s.children.find(x=>x.id===c.child);return l?(l.name||l.parent):k?k.name:'';};
 return {who,client};
}
function Way({c}:{c:Row}){
 const {tr}=useInterface();
 const [Icon,label,color]=c.status==='missed'?[PhoneMissed,'Пропущенный',C.missed]:c.dir==='in'?[PhoneIncoming,'Входящий',C.in]:[PhoneOutgoing,c.status==='noanswer'?'Без ответа':'Исходящий',C.out] as const;
 return <span className="call-way"><Icon size={15} color={color as string}/>{tr(label as string)}</span>;
}

/** One call: the player, the grade by criteria, mistakes, the text of the talk. */
export function CallCard({id,s,viewer,onClose,openLead,changed}:{id:string;s:State;viewer:Viewer;onClose:()=>void;openLead?:(id:string)=>void;changed?:()=>void}){
 const {tr}=useInterface(),{data:c,error,reload}=useLoad('one?id='+encodeURIComponent(id)),{who,client}=useNames(s),[busy,setBusy]=useState(false),[note,setNote]=useState('');
 const admin=viewer.kind==='admin',full=admin||mayRead(viewer,'calls'),r=c?.review;
 async function run(job:()=>Promise<unknown>,done:string){setBusy(true);setNote('');try{await job();setNote(done);reload();changed?.()}catch(e){setNote((e as Error).message)}finally{setBusy(false)}}
 return <SalesDialog title="Звонок" onClose={onClose} wide><div className="call-card">
  {error&&<p className="crm-error" role="alert">{tr(error)}</p>}{!c&&!error&&<p className="call-muted">{tr('Загрузка…')}</p>}
  {c&&<>
   <div className="call-head"><Way c={c}/><strong>{c.phone||tr('Номер скрыт')}</strong>{client(c)&&<span>{client(c)}</span>}<span>{dayText(c.stamp)}</span>{c.talk>0&&<span>{length(c.talk)}</span>}<span>{who(c)}</span><ScoreMark score={c.wrong?null:c.score}/></div>
   {c.rec?<audio className="call-player" controls preload="none" src={'/api/calls/rec?id='+encodeURIComponent(c.id)} onEnded={()=>{if(full&&!c.listened)void post('listened',{id:c.id}).then(()=>changed?.()).catch(()=>{})}}/>:c.status==='answered'&&<p className="call-muted">{tr('Записи разговора нет')}</p>}
   {c.ai==='wait'&&<p className="crm-info">{tr('Разговор ждёт разбора: его слушает AI.')}</p>}
   {c.ai==='error'&&<p className="crm-error">{tr('Разбор не удался')}: {tr(c.ai_error)}</p>}
   {c.ai==='skip'&&<p className="call-muted">{tr('Разговора почти нет')}</p>}
   {!!c.wrong&&<p className="crm-info">{tr('Разбор отмечен как неверный и не входит в аналитику.')}</p>}
   {r&&<>
    {r.summary&&<p className="call-summary">{r.summary}</p>}
    {r.complaint&&<p className={'call-complaint '+r.complaint.level}><TriangleAlert size={15}/><span><b>{tr(r.complaint.level==='heavy'?'Серьёзная жалоба':'Недовольство')}:</b> {r.complaint.about}{r.complaint.quote&&<i> «{r.complaint.quote}»</i>}</span></p>}
    <div className="call-grid"><section><h3>{tr('Оценка по критериям')}</h3><div className="call-criteria">{r.criteria.map((x:Row)=><div key={x.key} title={x.comment}><span>{tr(x.name)}</span><i><b style={{width:(x.score??0)*10+'%'}} className={x.score===null?'':scoreTone(x.score*10)}/></i><em>{x.score===null?'—':x.score}</em>{x.comment&&<small>{x.comment}</small>}</div>)}</div></section>
    <section><h3>{tr('Что узнали')}</h3><dl className="call-facts">{([['Родитель',r.facts.parent],['Ребёнок',r.facts.child],['Возраст',r.facts.age],['Хотят начать',r.facts.start],['Следующий шаг',r.next],['Визит',r.visit?r.visit.date.split('-').reverse().join('.')+' '+r.visit.time:''],['Перезвонить',r.followup?r.followup.date.split('-').reverse().join('.')+' '+r.followup.time+(r.followup.note?' — '+r.followup.note:''):'']] as const).filter(x=>x[1]).map(([k,v])=><div key={k}><dt>{tr(k)}</dt><dd>{v}</dd></div>)}</dl>
     {!!r.good.length&&<><h3>{tr('Что получилось')}</h3><ul className="call-good">{r.good.map((g:string,i:number)=><li key={i}><Check size={14}/>{g}</li>)}</ul></>}</section></div>
    {!!r.mistakes.length&&<section><h3>{tr('Ошибки и как сказать лучше')}</h3><ol className="call-mistakes">{r.mistakes.map((m:Row,i:number)=><li key={i}>{m.quote&&<q>{m.quote}</q>}<p>{m.why}</p>{m.better&&<p className="better"><b>{tr('Лучше')}:</b> {m.better}</p>}</li>)}</ol></section>}
    {!!r.missing.length&&<section><h3>{tr('Спросили, а у нас этого нет')}</h3><ul className="call-good">{r.missing.map((m:Row,i:number)=><li key={i}><b>{tr(m.name)}</b>{m.quote&&<i> «{m.quote}»</i>}</li>)}</ul></section>}
   </>}
   {c.voice&&<section><h3>{tr('Как звучал разговор')}</h3><p className="call-muted">{c.voice}</p></section>}
   {c.transcript&&<section><h3>{tr('Текст разговора')}</h3><div className="call-talk">{String(c.transcript).split('\n').filter(Boolean).map((line,i)=>{const m=/^(Operator|Mijoz):\s*(.*)$/.exec(line);return <p key={i} className={m?m[1]==='Operator'?'op':'pt':''}>{m?<><b>{tr(m[1]==='Operator'?'Сотрудник':'Родитель')}</b>{m[2]}</>:line}</p>})}</div></section>}
   <div className="crm-dialog-actions">{c.lead&&openLead&&s.crm?.leads.some(l=>l.id===c.lead)&&<button onClick={()=>openLead(c.lead)}>{tr('Открыть заявку')}</button>}
    {full&&c.ai==='done'&&<button disabled={busy} onClick={()=>run(()=>post('wrong',{id:c.id,value:!c.wrong}),c.wrong?'Разбор возвращён в аналитику':'Отмечено: разбор неверный')}>{tr(c.wrong?'Разбор верный':'Разбор неверный')}</button>}
    {admin&&c.status==='answered'&&c.ai!=='wait'&&<button disabled={busy} onClick={()=>run(()=>post('redo',{id:c.id}),'Разговор отправлен на разбор заново')}><RefreshCw size={15}/>{tr('Разобрать заново')}</button>}
    {admin&&typeof c.cost==='number'&&c.cost>0&&<span className="call-muted">{tr('Стоимость разбора')} ≈ ${c.cost.toFixed(3)}</span>}{note&&<span className="call-muted">{tr(note)}</span>}</div>
  </>}</div></SalesDialog>;
}

function Bars({title,rows,total}:{title:string;rows:Row[];total?:number}){
 const {tr}=useInterface(),max=Math.max(1,...rows.map(r=>r.n)),sum=total??rows.reduce((a,r)=>a+r.n,0);
 return <article className="call-panel"><h3>{tr(title)}</h3>{rows.length?<div className="call-bars">{rows.map(r=><div key={r.key??r.name} title={tr(r.name)+': '+r.n+(sum?' ('+Math.round(r.n*100/sum)+'%)':'')}><span>{tr(r.name)}</span><i><b style={{width:Math.max(2,r.n*100/max)+'%'}}/></i><em>{r.n}</em></div>)}</div>:<p className="call-muted">{tr('Пока нет данных')}</p>}</article>;
}
// the width of a box on the screen, followed when the window changes
function useWidth(){
 const ref=useRef<HTMLDivElement>(null),[w,setW]=useState(0);
 useEffect(()=>{const read=()=>{if(ref.current)setW(ref.current.clientWidth)};read();window.addEventListener('resize',read);return()=>window.removeEventListener('resize',read)},[]);
 return [ref,w] as const;
}
function Days({days}:{days:Row[]}){
 const {tr}=useInterface(),[tip,setTip]=useState<Row|null>(null),[box,width]=useWidth();
 // drawn at the real width of its box: nothing is scaled and nothing scrolls sideways
 const W=Math.max(260,width||900),H=190,base=H-24,max=Math.max(1,...days.map(d=>d.in+d.missed+d.out)),slot=(W-40)/Math.max(1,days.length),bw=Math.max(3,Math.min(22,slot-3)),step=Math.max(1,Math.ceil(36/slot));
 const series=[['in','Входящие',C.in],['missed','Пропущенные',C.missed],['out','Исходящие',C.out]] as const;
 return <article className="call-panel wide"><h3>{tr('Звонки по дням')}</h3><div className="call-legend">{series.map(([k,label,color])=><span key={k}><i style={{background:color}}/>{tr(label)}</span>)}</div>
  {days.length?<div className="call-chart" ref={box} onMouseLeave={()=>setTip(null)}><svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr('Звонки по дням')}>
   {[0.5,1].map(f=><g key={f}><line x1="34" x2={W} y1={base-f*(base-12)} y2={base-f*(base-12)} stroke="#e7eaf3"/><text x="28" y={base-f*(base-12)+4} textAnchor="end" fontSize="10" fill="#75809b">{Math.round(max*f)}</text></g>)}
   <line x1="34" x2={W} y1={base} y2={base} stroke="#cfd5e3"/>
   {days.map((d,i)=>{const x=38+i*slot+(slot-bw)/2;let y=base;return <g key={d.day} onMouseEnter={()=>setTip({...d,x:(x+bw/2)/W})}>
    <rect x={38+i*slot} y="0" width={slot} height={H} fill="transparent"/>
    {series.map(([k,,color])=>{const h=d[k]*(base-12)/max;if(!h)return null;y-=h;return <rect key={k} x={x} y={y+(y+h<base?1:0)} width={bw} height={Math.max(1,h-(y+h<base?2:1))} rx={bw>8?3:1} fill={color}/>})}
    {i%step===0&&<text x={x+bw/2} y={H-8} textAnchor="middle" fontSize="10" fill="#75809b">{d.day.slice(8)}.{d.day.slice(5,7)}</text>}</g>})}
  </svg>{tip&&<div className="call-tip" style={{left:Math.min(84,Math.max(4,tip.x*100))+'%'}}><b>{tip.day.split('-').reverse().join('.')}</b>{series.map(([k,label,color])=><span key={k}><i style={{background:color}}/>{tr(label)}: {tip[k]}</span>)}</div>}</div>:<p className="call-muted">{tr('За этот период звонков нет')}</p>}</article>;
}
// rgb = the series colour of C (incoming #0091bd, outgoing #6a4ce2)
function Hours({hours,title='Когда звонят (входящие, час × день недели)',rgb='0,145,189'}:{hours?:number[][];title?:string;rgb?:string}){
 const {tr}=useInterface();
 if(!hours)return null; // the calls service answered before it counted outgoing hours
 const used=hours[0].map((_,h)=>hours.some(d=>d[h]>0)),from=Math.min(8,used.indexOf(true)<0?8:used.indexOf(true)),to=Math.max(19,used.lastIndexOf(true)),max=Math.max(1,...hours.flat());
 const cols=Array.from({length:to-from+1},(_,i)=>from+i);
 return <article className="call-panel wide"><h3>{tr(title)}</h3><div className="tablewrap"><table className="call-heat"><thead><tr><th/>{cols.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{[1,2,3,4,5,6,0].map(d=><tr key={d}><th>{tr(['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][d])}</th>{cols.map(h=>{const n=hours[d][h],k=n/max;return <td key={h} title={tr(['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][d])+' '+h+':00 — '+n} style={n?{background:`rgba(${rgb},${0.12+k*0.78})`,color:k>0.5?'#fff':'#131f58'}:undefined}>{n||''}</td>})}</tr>)}</tbody></table></div></article>;
}

function Period({from,to,set}:{from:string;to:string;set:(from:string,to:string)=>void}){
 const {tr}=useInterface(),t=today(),month=t.slice(0,8)+'01',prevEnd=shiftDay(month,-1);
 const chips:[string,string,string][]=[['Сегодня',t,t],['7 дней',shiftDay(t,-6),t],['Этот месяц',month,t],['Прошлый месяц',prevEnd.slice(0,8)+'01',prevEnd]];
 return <div className="call-period">{chips.map(([label,a,b])=><button key={label} aria-pressed={from===a&&to===b} onClick={()=>set(a,b)}>{tr(label)}</button>)}<input aria-label={tr('С даты')} type="date" value={from} max={to} onChange={e=>e.target.value&&set(e.target.value,to)}/><input aria-label={tr('По дату')} type="date" value={to} min={from} max={t} onChange={e=>e.target.value&&set(from,e.target.value)}/></div>;
}

function CallTable({rows,s,open,extra}:{rows:Row[];s:State;open:(id:string)=>void;extra?:(c:Row)=>ReactNode}){
 const {tr}=useInterface(),{who,client}=useNames(s);
 return <div className="tablewrap"><table className="call-table"><thead><tr>{['Когда','Звонок','Номер','Сотрудник','Разговор','Оценка','Итог'].map(h=><th key={h}>{tr(h)}</th>)}</tr></thead><tbody>{rows.map(c=><tr key={c.id} onClick={()=>open(c.id)} className={c.listened?'':'fresh'}>
  <td>{dayText(c.stamp)}</td><td><Way c={c}/>{c.known==='new'&&<span className="call-new"><UserPlus size={12}/>{tr('новая заявка')}</span>}</td><td><strong>{c.phone||'—'}</strong>{client(c)&&<small>{client(c)}</small>}</td><td>{who(c)}</td>
  <td>{c.talk?length(c.talk):'—'}</td><td>{c.wrong?'—':<ScoreMark score={c.score}/>}{c.ai==='wait'&&<small>{tr('ждёт разбора')}</small>}{c.ai==='error'&&<small className="bad">{tr('ошибка разбора')}</small>}</td>
  <td className="call-sum"><div>{extra?extra(c):c.status==='missed'?(c.back_at?tr('Перезвонили'):<b className="bad">{tr('Не перезвонили')}</b>):c.summary}</div></td></tr>)}</tbody></table>{!rows.length&&<p className="crm-empty">{tr('Звонков по этим условиям нет')}</p>}</div>;
}

// how long the recording is, as the browser reads it (0 when it cannot)
const seconds=(f:File)=>new Promise<number>(done=>{const a=new Audio(),url=URL.createObjectURL(f),end=(n:number)=>{URL.revokeObjectURL(url);done(Number.isFinite(n)&&n>0?Math.round(n):0)};const t=setTimeout(()=>end(0),4000);a.preload='metadata';a.onloadedmetadata=()=>{clearTimeout(t);end(a.duration)};a.onerror=()=>{clearTimeout(t);end(0)};a.src=url;});
function Settings({s,say}:{s:State;say:(t:string)=>void}){
 const {tr}=useInterface(),{data,error,reload}=useLoad('settings'),[v,setV]=useState<Row|null>(null),[busy,setBusy]=useState(false),[err,setErr]=useState(''),file=useRef<HTMLInputElement>(null),[up,setUp]=useState<Row>({phone:'',dir:'in'});
 useEffect(()=>{if(data)setV({kind:data.pbx.kind,domain:data.pbx.domain,key:'',login:data.pbx.login,password:'',only:data.pbx.only.join(', '),on:data.pbx.on,enabled:data.enabled,actions:data.actions,minSec:data.minSec,lang:data.lang,gradeModel:data.gradeModel,owner:data.owner,phoneOn:data.phone.on,phoneDomain:data.phone.domain,phoneKey:'',ext:Object.entries(data.ext).map(([n,id])=>n+'='+id).join('\n'),geminiKey:'',claudeKey:''})},[data]);
 const people=directory(s).filter(p=>p.sales),set=(k:string,x:unknown)=>setV(o=>({...o,[k]:x}));
 async function save(){
  if(!v)return;setBusy(true);setErr('');
  try{
   const ext:Row={};for(const line of String(v.ext).split(/[\n,;]+/)){const m=/^\s*(\d{2,6}|m\d{1,9})\s*=\s*(\S.*?)\s*$/.exec(line.replace(/^\s*[мМM]/,'m'));if(m)ext[m[1]]=m[2];}
   await post('settings',{pbx:{kind:v.kind,domain:v.domain,key:v.key,login:v.login,password:v.password,only:String(v.only).split(/[ ,;]+/).filter(Boolean),on:v.on},enabled:v.enabled,actions:v.actions,minSec:Number(v.minSec),lang:v.lang,gradeModel:v.gradeModel,owner:v.owner,ext,phone:{on:v.phoneOn,domain:v.phoneDomain,key:v.phoneKey},geminiKey:v.geminiKey,claudeKey:v.claudeKey});
   say('Сохранено');reload();
  }catch(e){setErr((e as Error).message)}finally{setBusy(false)}
 }
 async function upload(){
  const f=file.current?.files?.[0];if(!f)return;setBusy(true);setErr('');
  try{
   if(f.size>5*1024*1024)throw new Error('Файл больше 5 МБ');
   await api('upload',{method:'POST',headers:{'Content-Type':'application/octet-stream','x-file-name':encodeURIComponent(f.name),'x-call-phone':String(up.phone),'x-call-dir':String(up.dir),'x-call-sec':String(await seconds(f))},body:f});
   say('Запись принята: разбор появится через 1–2 минуты');if(file.current)file.current.value='';
  }catch(e){setErr((e as Error).message)}finally{setBusy(false)}
 }
 if(error)return <p className="crm-error" role="alert">{tr(error)}</p>;
 if(!data||!v)return <p className="call-muted">{tr('Загрузка…')}</p>;
 const saveRow=<div className="crm-dialog-actions"><button className="primary" disabled={busy} onClick={save}><Check size={16}/>{tr(busy?'Сохраняем…':'Сохранить')}</button></div>;
 const st=data.status,ok=(on:boolean,yes:string,no:string)=><span className={'call-state '+(on?'on':'off')}>{tr(on?yes:no)}</span>;
 return <div className="call-settings">
  <article className="call-panel"><h3>{tr('Состояние')}</h3><dl className="call-facts">
   <div><dt>{tr('Телефонная станция')}</dt><dd>{ok(data.pbx.kind!=='none'&&(data.pbx.keySet||data.pbx.passSet),'подключена','не подключена')}{data.pbx.kind!=='none'&&!data.pbx.on&&<small className="bad"> {tr('приём звонков выключен')}</small>}{!!data.pbx.only.length&&<small> {tr('внутренние номера')}: {data.pbx.only.join(', ')}</small>}{st.syncError&&<small className="bad"> {st.syncError}</small>}</dd></div>
   {data.recs?.n>0&&<div><dt>{tr('Записи на нашем сервере')}</dt><dd>{data.recs.kept} / {data.recs.n}</dd></div>}<div><dt>Gemini ({tr('слушает запись')})</dt><dd>{ok(data.keys.gemini,'ключ подключён','ключа нет')}</dd></div>
   <div><dt>Claude ({tr('оценивает разговор')})</dt><dd>{ok(data.keys.claude,'ключ подключён','ключа нет')}</dd></div>
   <div><dt>{tr('Ждут разбора')}</dt><dd>{st.queue}{st.errors?' · '+tr('с ошибкой')+' '+st.errors:''}{st.paused&&<small className="bad"> {tr('пауза')}: {tr(st.paused)}</small>}</dd></div>
   <div><dt>{tr('Расход на AI (оценка)')}</dt><dd>{tr('сегодня')} ≈ ${st.today.cost.toFixed(2)} · {tr('за месяц')} ≈ ${st.month.cost.toFixed(2)} ({st.month.n} {tr('разборов')})</dd></div></dl></article>
  <article className="call-panel"><h3>{tr('Телефонная станция (АТС)')}</h3><div className="crm-form-grid">
   <label className="crm-field"><span>{tr('АТС')}</span><select value={v.kind} onChange={e=>set('kind',e.target.value)}>{Object.entries(data.kinds).map(([k,n])=><option key={k} value={k}>{tr(n as string)}</option>)}</select></label>
   {v.kind==='clicalls'&&<><label className="crm-field"><span>{tr('Логин')}</span><input autoComplete="off" value={v.login} onChange={e=>set('login',e.target.value)}/></label>
   <label className="crm-field full"><span>{tr('Пароль')}{data.pbx.passSet&&' — '+tr('сохранён; введите только чтобы заменить')}</span><input type="password" autoComplete="new-password" value={v.password} onChange={e=>set('password',e.target.value)}/></label></>}
   {v.kind==='onlinepbx'&&<><label className="crm-field"><span>{tr('Домен АТС')}</span><input value={v.domain} placeholder="pbx12345.onpbx.ru" onChange={e=>set('domain',e.target.value)}/></label>
   <label className="crm-field full"><span>{tr('Ключ API')}{data.pbx.keySet&&' — '+tr('сохранён; введите только чтобы заменить')}</span><input type="password" autoComplete="off" value={v.key} onChange={e=>set('key',e.target.value)}/></label></>}
   {v.kind==='moizvonki'&&<><label className="crm-field"><span>{tr('Адрес кабинета')}</span><input value={v.domain} placeholder="namuna.moizvonki.ru" onChange={e=>set('domain',e.target.value)}/></label>
   <label className="crm-field"><span>{tr('E-mail администратора')}</span><input type="email" autoComplete="off" value={v.login} onChange={e=>set('login',e.target.value)}/></label>
   <label className="crm-field full"><span>{tr('Ключ API (Настройки → Интеграция)')}{data.pbx.keySet&&' — '+tr('сохранён; введите только чтобы заменить')}</span><input type="password" autoComplete="off" value={v.key} onChange={e=>set('key',e.target.value)}/></label>
   <p className="call-muted full">{tr('На смартфон сотрудника ставится приложение «Мои звонки» и входит под его логином. Звонки и записи приходят сюда раз в 30 секунд, записи хранятся на нашем сервере. «Позвонить» в программе набирает номер на смартфоне сотрудника.')}</p></>}
   {v.kind!=='none'&&<>{v.kind!=='moizvonki'&&<label className="crm-field full"><span>{tr('Только эти внутренние номера — если станция общая с другой организацией (пусто = все звонки)')}</span><input value={v.only} placeholder="110, 111" onChange={e=>set('only',e.target.value)}/></label>}
   <label className="crm-check full"><input type="checkbox" checked={v.on} onChange={e=>set('on',e.target.checked)}/>{tr('Забирать звонки со станции')}</label></>}
   <label className="crm-field full"><span>{tr('Внутренние номера сотрудников: по одному в строке, «номер=сотрудник»')}</span><textarea rows={3} value={v.ext} placeholder={'101='+(people[1]?.id??people[0]?.id??'')} onChange={e=>set('ext',e.target.value)}/><small className="call-muted">{people.map(p=>tr(p.name)+' = '+p.id).join(' · ')}</small>{!!data.mzUsers?.length&&<small className="call-muted">{tr('Пользователи «Мои звонки»')}: {data.mzUsers.map((u:Row)=>u.code+' — '+u.name+' ('+u.email+')').join(' · ')}. {tr('Пример')}: {data.mzUsers[0].code}={people[0]?.id??''}</small>}</label>
   <label className="crm-field full"><span>{tr('Кому назначать новые заявки из звонков, если номер сотрудника не указан')}</span><select value={v.owner} onChange={e=>set('owner',e.target.value)}>{people.map(p=><option key={p.id} value={p.id}>{tr(p.name)}</option>)}</select></label></div>{err&&<p className="crm-error" role="alert">{tr(err)}</p>}{saveRow}</article>
  <article className="call-panel"><h3>{tr('Веб-телефон')}</h3><p className="call-muted">{tr('Сотрудник говорит с родителями прямо из программы: маленькое окно телефона показывает, что он на линии. У каждого свой внутренний номер из списка «номер=сотрудник».')}</p><div className="crm-form-grid">
   <label className="crm-check full"><input type="checkbox" checked={!!v.phoneOn} onChange={e=>set('phoneOn',e.target.checked)}/>{tr('Включить веб-телефон')}</label>
   {v.kind!=='onlinepbx'&&<><label className="crm-field"><span>{tr('Домен onlinePBX')}</span><input value={v.phoneDomain} placeholder="pbx12345.onpbx.ru" onChange={e=>set('phoneDomain',e.target.value)}/></label>
   <label className="crm-field full"><span>{tr('Ключ API')}{data.phone.keySet&&' — '+tr('сохранён; введите только чтобы заменить')}</span><input type="password" autoComplete="off" value={v.phoneKey} onChange={e=>set('phoneKey',e.target.value)}/></label></>}</div></article>
  <article className="call-panel"><h3>{tr('Разбор разговоров (AI)')}</h3><div className="crm-form-grid">
   <label className="crm-check full"><input type="checkbox" checked={v.enabled} onChange={e=>set('enabled',e.target.checked)}/>{tr('AI слушает и оценивает разговоры')}</label>
   <label className="crm-check full"><input type="checkbox" checked={v.actions} onChange={e=>set('actions',e.target.checked)}/>{tr('AI дополняет карточку заявки (имена, возраст) и ставит следующую задачу')}</label>
   <label className="crm-field"><span>{tr('Не разбирать разговоры короче, секунд')}</span><input type="number" min={5} max={600} value={v.minSec} onChange={e=>set('minSec',e.target.value)}/></label>
   <label className="crm-field"><span>{tr('Язык разбора')}</span><select value={v.lang} onChange={e=>set('lang',e.target.value)}><option value="uz">O‘zbekcha</option><option value="ru">Русский</option></select></label>
   <label className="crm-field"><span>{tr('Кто оценивает')}</span><select value={v.gradeModel} onChange={e=>set('gradeModel',e.target.value)}>{data.gradeModels.map((m:string)=><option key={m} value={m}>{m}</option>)}</select></label>
   <label className="crm-field"><span>{tr('Новый ключ Gemini (необязательно)')}</span><input type="password" autoComplete="off" value={v.geminiKey} onChange={e=>set('geminiKey',e.target.value)}/></label>
   <label className="crm-field"><span>{tr('Новый ключ Claude (необязательно)')}</span><input type="password" autoComplete="off" value={v.claudeKey} onChange={e=>set('claudeKey',e.target.value)}/></label></div>
   {err&&<p className="crm-error" role="alert">{tr(err)}</p>}{saveRow}</article>
  <article className="call-panel"><h3>{tr('Загрузить запись разговора')}</h3><p className="call-muted">{tr('Разговор с мобильного телефона: файл mp3, m4a, wav, ogg — до 5 МБ. Он пройдёт тот же разбор и попадёт в заявку по номеру.')}</p><div className="crm-form-grid">
   <label className="crm-field"><span>{tr('Телефон родителя')}</span><input type="tel" value={up.phone} onChange={e=>setUp({...up,phone:e.target.value})}/></label>
   <label className="crm-field"><span>{tr('Звонок')}</span><select value={up.dir} onChange={e=>setUp({...up,dir:e.target.value})}><option value="in">{tr('Входящий')}</option><option value="out">{tr('Исходящий')}</option></select></label>
   <label className="crm-field full"><span>{tr('Файл записи')}</span><input ref={file} type="file" accept=".mp3,.m4a,.wav,.ogg,.aac,.amr,audio/*"/></label></div>
   <div className="crm-dialog-actions"><button disabled={busy} onClick={upload}><Upload size={16}/>{tr('Загрузить')}</button></div></article></div>;
}

export function CallsDesk({s,viewer,demo,say,openLead}:{s:State;viewer:Viewer;demo:boolean;say:(t:string)=>void;openLead:(id:string)=>void}){
 const {tr}=useInterface(),admin=viewer.kind==='admin',t=today();
 const [tab,setTab]=useState<Tab>('overview'),[range,setRange]=useState({from:t.slice(0,8)+'01',to:t}),[dir,setDir]=useState(''),[status,setStatus]=useState(''),[q,setQ]=useState(''),[type,setType]=useState(''),[card,setCard]=useState(''),[tick,setTick]=useState(0);
 const span='from='+range.from+'&to='+range.to;
 const stats=useLoad(demo?null:'stats?'+span+'&t='+tick);
 const list=useLoad(demo||!(tab==='calls'||tab==='missed'||tab==='complaints')?null:'list?'+span+(tab==='missed'?'&status=open':tab==='complaints'?'&complaint=1':(dir?'&dir='+dir:'')+(status?'&status='+status:'')+(type?'&type='+type:'')+(q.replace(/\D/g,'').length>=3?'&q='+q.replace(/\D/g,''):''))+'&t='+tick);
 const refresh=()=>setTick(x=>x+1),T=stats.data?.totals,names=stats.data?.names;
 const menu:MenuItem[]=([['overview','Обзор',Gauge,'blue'],['analytics','Аналитика',ChartNoAxesColumn,'violet'],['demand','Спрос',TrendingUp,'teal'],['staff','Сотрудники',Users,'amber'],['calls','Звонки',PhoneIncoming,'green'],['missed','Пропущенные',PhoneMissed,'red',T?.missedOpen],['complaints','Жалобы',TriangleAlert,'red',T?.complaints],['settings','Настройки',Settings2,'blue']] as [Tab,string,LucideIcon,string,number?][]).filter(m=>m[0]!=='settings'||admin).map(([id,label,icon,tone,badge])=>({id,label,icon,tone,badge}));
 const figures=tab==='overview'||tab==='analytics'||tab==='demand'||tab==='staff';
 const jump=(next:Tab,st='',ty='')=>{setTab(next);setStatus(st);setType(ty);setDir('')};
 return <div className="crm-page calls-page crm-shell"><CrmMenu items={menu} value={tab} pick={id=>jump(id as Tab)}/><div className="crm-main">
  <Head icon={menu.find(m=>m.id===tab)?.icon??AudioLines} title={about[tab][0]} note={tr(about[tab][1])}>{!demo&&tab!=='settings'&&<Period from={range.from} to={range.to} set={(from,to)=>setRange({from,to})}/>}<button onClick={refresh} title={tr('Обновить')} aria-label={tr('Обновить')}><RefreshCw size={16}/></button></Head>
  {demo?<div className="crm-empty"><AudioLines size={28}/><div><h3>{tr('В демонстрации звонков нет')}</h3><p>{tr('Звонки появляются в рабочей базе после подключения телефонной станции.')}</p></div></div>:<>
  {figures&&stats.error&&<p className="crm-error" role="alert">{tr(stats.error)}</p>}{figures&&!stats.data&&!stats.error&&<p className="call-muted">{tr('Загрузка…')}</p>}
  {tab==='overview'&&T&&(()=>{
   const inOk=T.in-T.missed,outOk=T.out-T.noanswer,share=(n:number)=>T.total?n*100/T.total:0,results:Row[]=stats.data.results,top=Math.max(1,...results.map(r=>r.n));
   const parts:[string,number,string,string,()=>void][]=[
    ['Входящие',inOk,'in',T.avgWait!==null?tr('ответ через')+' '+T.avgWait+' '+tr('сек.'):tr('состоялся разговор'),()=>{jump('calls','answered');setDir('in')}],
    ['Пропущенные',T.missed,'missed',T.missedOpen?tr('не перезвонили')+': '+T.missedOpen:tr('всем перезвонили'),()=>jump('calls','missed')],
    ['Исходящие',outOk,'out',tr('состоялся разговор'),()=>{jump('calls','answered');setDir('out')}],
    ['Без ответа',T.noanswer,'none',tr('мы звонили — не ответили'),()=>jump('calls','noanswer')],
    ['Разобрано',T.analysed,'ai',tr('средняя оценка')+': '+(T.avgScore??'—'),()=>jump('calls','answered')]];
   const alerts:[string,number,string,string,()=>void][]=[
    ['Пропущенные без перезвона',T.missedOpen,'родителю ещё не перезвонили','red',()=>jump('missed')],
    ['Жалобы за период',T.complaints,'разговоры с недовольством','amber',()=>jump('complaints')],
    ['Без ответа',T.noanswer,'мы звонили — не ответили','blue',()=>jump('calls','noanswer')],
    ['Не разобрано',Math.max(0,inOk+outOk-T.analysed),'разговоры без разбора','gray',()=>jump('calls','answered')]];
   return <><div className="ca-over"><article className="call-panel ca-calls"><h3><PhoneIncoming size={16}/>{tr('Звонки')}</h3>
     <p className="ca-total"><strong>{T.total}</strong>{tr('звонков')}<span>↓ {T.in} {tr('входящих')} · ↑ {T.out} {tr('исходящих')} · {tr('ответили на')} <b>{T.in?Math.round(inOk*100/T.in):0}%</b> {tr('входящих')}</span></p>
     <div className="ca-bar" aria-hidden="true">{parts.slice(0,4).map(([label,n,kind])=>n>0&&<i key={label} className={kind} style={{width:share(n)+'%'}}/>)}</div>
     <div className="ca-parts">{parts.map(([label,n,kind,sub,fn])=><button key={label} className={kind} onClick={fn}><small><i/>{tr(label)}</small><strong>{n}{kind!=='ai'&&<em>{Math.round(share(n))}%</em>}</strong><span>{sub}</span></button>)}</div></article>
    <article className="ca-hero"><small>{tr('Итог звонков')}</small><strong>{T.newLeads}</strong><span>{tr('новых заявок из звонков')}</span>
     <div className="ca-hero-box"><small>{tr('Средняя оценка')}</small><b>{T.avgScore??'—'}</b><span>{tr('разобрано')}: {T.analysed}</span></div>
     {results.slice(0,4).map(r=><div key={r.key??r.name} className="ca-hero-line"><span>{tr(r.name)}</span><b>{r.n}</b><i><u style={{width:r.n*100/top+'%'}}/></i></div>)}</article></div>
    <article className="call-panel ca-alert"><h3><TriangleAlert size={16}/>{tr('Требует внимания')}</h3><div className="ca-alerts">{alerts.map(([label,n,note,tone,fn])=><button key={label} className={n?tone:'ok'} onClick={fn}><small>{tr(label)}</small><strong>{n}</strong><span>{tr(note)}</span></button>)}</div></article>
    <div className="call-panels"><Days days={stats.data.days}/></div></>})()}
  {tab==='analytics'&&stats.data&&<div className="call-panels ca-pair"><Hours hours={stats.data.hours}/><Hours hours={stats.data.hoursOut} title="Когда звоним (исходящие, час × день недели)" rgb="106,76,226"/><Days days={stats.data.days}/><Bars title="Кто звонит" rows={stats.data.types}/><Bars title="Чем закончился разговор" rows={stats.data.results}/></div>}
  {tab==='demand'&&stats.data&&<div className="call-panels"><Bars title="О чём спрашивают" rows={stats.data.topics}/><Bars title="Почему не договорились" rows={stats.data.objections}/><Bars title="Откуда узнали о саде" rows={stats.data.sources}/>
    <article className="call-panel"><h3>{tr('Спросили, а у нас этого нет')}</h3>{stats.data.missing.length?<div className="call-bars">{sameNames(stats.data.missing).map((m:Row,_i:number,all:Row[])=><div key={m.name} title={m.quotes.join(' · ')}><span>{tr(m.name)}</span><i><b style={{width:Math.max(2,m.n*100/all[0].n)+'%'}}/></i><em>{m.n}</em></div>)}</div>:<p className="call-muted">{tr('Пока нет данных')}</p>}</article></div>}
  {tab==='staff'&&stats.data&&<div className="call-panels"><article className="call-panel wide"><h3>{tr('Средняя оценка по критериям (из 10)')}</h3><div className="call-criteria two">{stats.data.criteria.map((x:Row)=><div key={x.key}><span>{tr(x.name)}</span><i><b style={{width:(x.avg??0)*10+'%'}} className={x.avg===null?'':scoreTone(x.avg*10)}/></i><em>{x.avg===null?'—':x.avg}</em></div>)}</div></article>
    <article className="call-panel wide"><h3>{tr('Сотрудники')}</h3><Operators rows={stats.data.operators} s={s}/></article></div>}
  {tab==='calls'&&<><div className="crm-searchbar call-filters"><div className="crm-search"><Search size={17}/><input aria-label={tr('Поиск по номеру')} placeholder={tr('Номер телефона')} value={q} onChange={e=>setQ(e.target.value)}/></div>
    <select aria-label={tr('Направление')} value={dir} onChange={e=>setDir(e.target.value)}><option value="">{tr('Все звонки')}</option><option value="in">{tr('Входящие')}</option><option value="out">{tr('Исходящие')}</option></select>
    <select aria-label={tr('Состояние')} value={status} onChange={e=>setStatus(e.target.value)}><option value="">{tr('Любой итог')}</option><option value="answered">{tr('Состоялся разговор')}</option><option value="missed">{tr('Пропущенные')}</option><option value="noanswer">{tr('Без ответа')}</option></select>
    {names&&<select aria-label={tr('Кто звонит')} value={type} onChange={e=>setType(e.target.value)}><option value="">{tr('Кто звонит')}</option>{Object.entries(names.TYPES).map(([k,n])=><option key={k} value={k}>{tr(n as string)}</option>)}</select>}
    {list.data&&<span className="call-muted">{tr('Найдено')}: {list.data.total}</span>}</div></>}
  {(tab==='calls'||tab==='missed'||tab==='complaints')&&<>{list.error&&<p className="crm-error" role="alert">{tr(list.error)}</p>}
   {tab==='missed'&&<p className="call-muted">{tr('Пропущенные звонки, по которым родителю ещё не перезвонили.')}</p>}
   {list.data&&<CallTable rows={list.data.rows} s={s} open={setCard} extra={tab==='complaints'?c=><><b className={c.complaint==='heavy'?'bad':''}>{tr(c.complaint==='heavy'?'Серьёзная жалоба':'Недовольство')}</b> · {c.summary}{!c.listened&&<small> {tr('не прослушано')}</small>}</>:undefined}/>}</>}
  {tab==='settings'&&admin&&<Settings s={s} say={say}/>}</>}
  {card&&<CallCard id={card} s={s} viewer={viewer} onClose={()=>setCard('')} changed={refresh} openLead={mayRead(viewer,'crm')||admin?id=>{setCard('');openLead(id)}:undefined}/>}
 </div></div>;
}
function Operators({rows,s}:{rows:Row[];s:State}){
 const {tr}=useInterface(),{who}=useNames(s);
 if(!rows.length)return <p className="call-muted">{tr('Пока нет данных')}</p>;
 return <div className="tablewrap"><table className="call-table plain"><thead><tr>{['Сотрудник','Звонков','Разговоров','Время в разговоре','Разобрано','Средняя оценка','Ошибок на разговор'].map(h=><th key={h}>{tr(h)}</th>)}</tr></thead><tbody>{rows.map(o=><tr key={o.who+o.ext}><td><strong>{who(o)}</strong></td><td data-label={tr('Звонков')}>{o.calls}</td><td data-label={tr('Разговоров')}>{o.answered}</td><td data-label={tr('Время в разговоре')}>{length(o.talk)}</td><td data-label={tr('Разобрано')}>{o.n}</td><td data-label={tr('Средняя оценка')}>{o.n<5?<small>{o.avgScore??'—'} · {tr('мало данных')}</small>:<ScoreMark score={o.avgScore}/>}</td><td data-label={tr('Ошибок на разговор')}>{o.n?(o.mistakes/o.n).toFixed(1):'—'}</td></tr>)}</tbody></table></div>;
}
