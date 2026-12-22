'use client';
import {useMemo,useState} from 'react';
import {Check,Download,Hourglass,Sprout,Trophy,Undo2,X,type LucideIcon} from 'lucide-react';
import {useInterface} from '../lib/language';
import {localNow,shiftDay} from '../lib/crm-data';
import {workbook} from '../lib/crm-excel';
import {MIN_DECIDED,trialStats,type TrialChild,type TrialCounts,type TrialGroup,type TrialOutcome} from '../lib/trial-stats';
import type {State} from '../lib/model';
import {SalesDialog} from './crm-forms';
import {Head,Seg} from './crm-views';

/* «Пробные дни»: per group and per teacher, how many children came for a trial day in the period and how many stayed.
   The four outcomes wear the status colours, always with an icon and a word beside them. */
const OUT:Record<TrialOutcome,{label:string;icon:LucideIcon}>={kept:{label:'Остался',icon:Check},pending:{label:'Думает',icon:Hourglass},left:{label:'Ушёл после зачисления',icon:Undo2},lost:{label:'Не остался',icon:X}};
const ORDER:TrialOutcome[]=['kept','pending','left','lost'];
type Preset='month'|'prev'|'q'|'half'|'year'|'custom';
const monthStart=(d:string)=>d.slice(0,7)+'-01';
const addMonths=(d:string,n:number)=>{const x=new Date(Date.UTC(Number(d.slice(0,4)),Number(d.slice(5,7))-1+n,1));return x.toISOString().slice(0,10)};
function range(p:Preset,today:string):[string,string]{
 if(p==='prev'){const s=addMonths(today,-1);return [s,shiftDay(monthStart(today),-1)]}
 // a period that holds today runs to the month's end, so trial days already booked ahead show as well
 const monthEnd=shiftDay(addMonths(today,1),-1);
 if(p==='q')return [addMonths(today,-2),monthEnd];
 if(p==='half')return [addMonths(today,-5),monthEnd];
 if(p==='year')return [today.slice(0,4)+'-01-01',monthEnd];
 return [monthStart(today),monthEnd];
}

function Ring({rate,size=86,label=true}:{rate:number|null;size?:number;label?:boolean}){
 const r=34,len=2*Math.PI*r,part=rate===null?0:Math.max(0,Math.min(100,rate))/100;
 return <svg className="tr-ring" width={size} height={size} viewBox="0 0 80 80" role="img" aria-label={rate===null?'—':String(rate).replace('.',',')+'%'}>
  <circle cx="40" cy="40" r={r} className="track"/>
  {part>0&&<circle cx="40" cy="40" r={r} className="arc" strokeDasharray={`${len*part} ${len}`} transform="rotate(-90 40 40)"/>}
  {label&&<text x="40" y="44" textAnchor="middle">{rate===null?'—':Math.round(rate)+'%'}</text>}
 </svg>;
}

function Bar({x,max,tr}:{x:TrialCounts;max:number;tr:(s:string)=>string}){
 const all=x.kept+x.pending+x.left+x.lost;
 return <div className="tr-bar" style={{width:Math.max(8,max?all/max*100:0)+'%'}}>{ORDER.map(o=>x[o]>0&&<span key={o} className={'o-'+o} style={{flexGrow:x[o]}} data-tip={tr(OUT[o].label)+': '+x[o]} aria-label={tr(OUT[o].label)+': '+x[o]}/>)}</div>;
}

function Bead({c,open,tr,gn}:{c:TrialChild;open:(id:string)=>void;tr:(s:string)=>string;gn:(id:string)=>string}){
 const I=OUT[c.outcome].icon,tip=[c.name,c.days.map(d=>d.slice(8)+'.'+d.slice(5,7)).join(', '),tr(OUT[c.outcome].label)+(c.reason?' — '+tr(c.reason):'')+(c.joinedGroup?' → '+gn(c.joinedGroup):'')].join(' · ');
 return <button className={'tr-bead o-'+c.outcome} data-tip={tip} aria-label={tip} onClick={()=>open(c.leadId)}><I size={12} strokeWidth={3}/></button>;
}

export function TrialStats({s,openLead}:{s:State;openLead:(id:string)=>void}){
 const {tr,locale}=useInterface(),today=localNow().slice(0,10);
 const [preset,setPreset]=useState<Preset>('q'),[custom,setCustom]=useState<[string,string]>(range('q',today)),[drill,setDrill]=useState<TrialGroup|null>(null);
 const [start,end]=preset==='custom'?custom:range(preset,today),valid=Boolean(start&&end&&start<=end);
 const r=useMemo(()=>valid?trialStats(s,{start,end,today}):null,[s,start,end,today,valid]);
 const gn=(id:string)=>s.groups.find(g=>g.id===id)?.name??'—',pct=(v:number|null)=>v===null?'—':String(v).replace('.',',')+'%';
 const fmt=(d:string)=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
 const days=(n:number|null)=>n===null?'—':String(n).replace('.',',')+' '+tr('дн.');
 const open=(id:string)=>{setDrill(null);openLead(id)};
 const pick=(p:Preset)=>{if(p==='custom')setCustom([start,end]);setPreset(p)};
 function exportFile(){
  if(!r)return;
  const head=[tr('Пришли на пробный'),tr('Остались'),tr('Думают'),tr('Ушли после зачисления'),tr('Не остались'),tr('Удержание, %'),tr('Не пришли'),tr('Дней до решения')];
  const nums=(x:TrialCounts)=>[x.came,x.kept,x.pending,x.left,x.lost,x.rate,x.missed,x.avgDays];
  const file=workbook([
   {name:tr('Группы'),rows:[[tr('Период'),start,end],[],[tr('Группа'),tr('Воспитатель'),...head],...r.groups.map(g=>[g.name,g.teacher,...nums(g)]),[tr('Всего'),'',...nums(r.total)]]},
   {name:tr('Воспитатели'),rows:[[tr('Воспитатель'),tr('Группы'),...head],...r.teachers.map(t=>[t.teacher,t.groups.join(', '),...nums(t)])]},
   {name:tr('Дети'),rows:[[tr('Ребёнок'),tr('Группа'),tr('Пробные дни'),tr('Результат'),tr('Причина'),tr('Перешёл в группу'),tr('Оплата'),tr('Дней до решения')],...r.children.map(c=>[c.name,gn(c.groupId),c.days.join(', '),tr(OUT[c.outcome].label),c.reason?tr(c.reason):'',c.joinedGroup?gn(c.joinedGroup):'',c.paid?tr('да'):'',c.decisionDays])]}]);
  const url=URL.createObjectURL(file),link=document.createElement('a');link.href=url;link.download='NAMUNA-BABY-probnye-'+start+'_'+end+'.xlsx';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 const best=r?.teachers.find(t=>t.kept+t.left+t.lost>=MIN_DECIDED&&t.rate!==null);
 const why=new Map<string,number>();for(const g of r?.groups??[])for(const [k,n] of g.reasons)why.set(k,(why.get(k)??0)+n);
 const topWhy=[...why].sort((a,b)=>b[1]-a[1])[0];
 const maxT=Math.max(0,...(r?.teachers??[]).map(t=>t.kept+t.pending+t.left+t.lost));
 return <section className="crm-surface trials fb-panel">
  <Head icon={Sprout} title="Пробные дни" note={tr('сколько детей пришли на пробный день и сколько из них остались — по группам и воспитателям')}>
   <Seg value={preset} set={pick} items={[['month','Этот месяц'],['prev','Прошлый месяц'],['q','3 месяца'],['half','Полгода'],['year','Год'],['custom','Период']]}/>
   {preset==='custom'&&<>{[0,1].map(i=><input key={i} type="date" aria-label={tr(i?'По дату':'С даты')} value={custom[i]} onChange={e=>setCustom(old=>i?[old[0],e.target.value]:[e.target.value,old[1]])}/>)}</>}
   <button disabled={!r} onClick={exportFile}><Download size={16}/>Excel</button>
  </Head>
  {!r?<p className="crm-error">{tr('Проверьте период отчёта')}</p>:<>
  <p className="tr-period">{fmt(start)} — {fmt(end<today?end:today)}</p>
  <div className="tr-hero">
   <div className="tr-tile main"><Ring rate={r.total.rate} size={84} label={false}/><div><small>{tr('Удержание')}</small><strong>{pct(r.total.rate)}</strong><span>{r.total.kept} {tr('из')} {r.total.kept+r.total.left+r.total.lost} {tr('решивших семей остались')}</span></div></div>
   <div className="tr-tile"><small>{tr('Пришли на пробный')}</small><strong>{r.total.came}</strong><span>{r.total.upcoming?r.total.upcoming+' '+tr('ещё записаны'):tr('детей')}</span></div>
   {ORDER.map(o=>{const I=OUT[o].icon,n=o==='left'?r.total.left:r.total[o];return <div key={o} className={'tr-tile o-'+o}><small><i><I size={12} strokeWidth={3}/></i>{tr(OUT[o].label)}</small><strong>{n}</strong><span>{o==='pending'?days(r.total.avgDays)+' '+tr('в среднем до решения'):o==='lost'&&topWhy?tr('чаще всего')+': '+tr(topWhy[0]):o==='kept'?r.children.filter(c=>c.outcome==='kept'&&c.paid).length+' '+tr('уже оплатили'):'\u00a0'}</span></div>})}
   <div className="tr-tile"><small>{tr('Не пришли')}</small><strong>{r.total.missed}</strong><span>{tr('записались, но не пришли')}</span></div>
  </div>
  {!r.children.length&&!r.total.missed&&!r.total.upcoming?<div className="crm-empty tr-empty"><Sprout size={30}/><div><h3>{tr('За этот период пробных дней нет')}</h3><p>{tr('Пробный день записывается в заявке: «Записать на визит» → «Пробный день», с группой и датой. В табеле группы ребёнок появляется в этот день, воспитатель ставит «Пробный день» — и он попадает сюда. После решения семьи заявку зачисляют или закрывают с причиной.')}</p></div></div>:<>
  {best&&<div className="tr-best"><Trophy size={22}/><div><b>{tr('Лучше всех удерживает')}: {best.teacher}</b><span>{best.groups.join(', ')} · {pct(best.rate)} · {best.kept} {tr('из')} {best.kept+best.left+best.lost}</span></div></div>}
  <div className="tr-legend">{ORDER.map(o=>{const I=OUT[o].icon;return <span key={o}><i className={'o-'+o}><I size={11} strokeWidth={3}/></i>{tr(OUT[o].label)}</span>})}</div>
  <article className="tr-board"><h3>{tr('Кто лучше удерживает')}</h3>
   {r.teachers.map((t,i)=>{const decided=t.kept+t.left+t.lost,ranked=decided>=MIN_DECIDED;return <div key={t.teacher} className="tr-row">
    <span className={'tr-rank'+(ranked&&i<3?' m'+(i+1):'')}>{ranked?i+1:'·'}</span>
    <div className="tr-who"><b>{t.teacher}</b><small>{t.groups.join(', ')}</small></div>
    <div className="tr-track"><Bar x={t} max={maxT} tr={tr}/><small>{t.came} {tr('на пробном')}{t.missed?' · '+t.missed+' '+tr('не пришли'):''}{t.avgDays!==null?' · '+days(t.avgDays)+' '+tr('до решения'):''}</small></div>
    <div className="tr-rate"><strong>{pct(t.rate)}</strong><small>{ranked?t.kept+' '+tr('из')+' '+decided:tr('мало решений')}</small></div>
   </div>})}
  </article>
  <div className="tr-groups">{r.groups.map(g=><article key={g.groupId} className={'tr-group'+(g.came?'':' quiet')}>
   <header><Ring rate={g.rate} size={70}/><div><h3>{g.name}</h3><small>{g.teacher||tr('воспитатель не указан')}</small><p><b>{g.came}</b> {tr('на пробном')} · <b>{g.kept}</b> {tr('остались')}</p></div></header>
   {g.children.length?<div className="tr-beads">{g.children.map(c=><Bead key={c.leadId} c={c} open={open} tr={tr} gn={gn}/>)}</div>:<p className="tr-none">{tr('В этот период пробных не было')}</p>}
   <div className="tr-foot">{g.reasons.length>0&&<span className="tr-why">{g.reasons.map(([k,n])=><em key={k}>{tr(k)} {n}</em>)}</span>}
    {(g.missed>0||g.upcoming>0)&&<small>{g.missed?g.missed+' '+tr('не пришли'):''}{g.missed&&g.upcoming?' · ':''}{g.upcoming?g.upcoming+' '+tr('ещё записаны'):''}</small>}
    {g.children.length>0&&<button className="textbtn" onClick={()=>setDrill(g)}>{tr('Список детей')}</button>}</div>
  </article>)}</div></>}</>}
  {drill&&<SalesDialog wide title={drill.name+' · '+tr('пробные дни')} onClose={()=>setDrill(null)}><div className="crm-drill tr-drill"><div className="tablewrap"><table><thead><tr>{['Ребёнок','Пробные дни','Результат','Подробности','До решения'].map(h=><th key={h}>{tr(h)}</th>)}</tr></thead>
   <tbody>{drill.children.map(c=>{const I=OUT[c.outcome].icon;return <tr key={c.leadId}><td data-label={tr('Ребёнок')}><button className="textbtn" onClick={()=>open(c.leadId)}>{c.name}</button></td><td data-label={tr('Пробные дни')}>{c.days.map(fmt).join(', ')}</td>
    <td data-label={tr('Результат')}><span className={'tr-pill o-'+c.outcome}><I size={12} strokeWidth={3}/>{tr(OUT[c.outcome].label)}</span></td>
    <td data-label={tr('Подробности')}>{[c.outcome==='pending'?tr(c.stage):'',c.reason?tr(c.reason):'',c.joinedGroup?tr('в группе')+' '+gn(c.joinedGroup):'',c.paid?tr('оплата получена'):''].filter(Boolean).join(' · ')||'—'}</td>
    <td data-label={tr('До решения')}>{days(c.decisionDays)}</td></tr>})}</tbody></table></div></div></SalesDialog>}
 </section>;
}
