'use client';
// «RNP»: the advertising funnel by channel and by day, after the clinic's FMS RNP table (smm/rnp). Test data until
// the kindergarten's targeting starts — see lib/rnp.ts. Row names stay in Uzbek Latin in both languages, as in FMS.
// The plan is typed in the yellow cells of a channel (action «rnpPlan»); JAMI is the channels' plans added up.
import {useMemo,useState,type KeyboardEvent} from 'react';
import {ChevronLeft,ChevronRight,Download,FlaskConical,Target} from 'lucide-react';
import {useInterface} from '../lib/language';
import {localNow} from '../lib/crm-data';
import {workbook} from '../lib/crm-excel';
import type {State} from '../lib/model';
import {PLAN_KEYS,ROWS,done,forecast,planFigures,sampleMonth,sumPlans,total,type Figures,type Plan,type Row} from '../lib/rnp';
import type {SalesAction} from './crm-forms';
import {Head} from './crm-views';

type Table={id:string;name:string;days:Figures[];plan:Figures;parts?:number;/** the channel's own plan (typed cells) */raw?:Plan;typed?:string[]};
const MONTHS_UZ=['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
const shiftMonth=(m:string,k:number)=>{const d=new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7))-1+k,1));return d.toISOString().slice(0,7)};

export function Rnp({s,act,canPlan}:{s:State;act:SalesAction;canPlan:boolean}){
 const {tr,money,language,locale}=useInterface(),today=localNow().slice(0,10);
 const [month,setMonth]=useState(today.slice(0,7)),[view,setView]=useState('jami'),[err,setErr]=useState('');
 const data=useMemo(()=>sampleMonth(month,today,s.rnpPlans??{}),[month,today,s.rnpPlans]);
 const jami:Table={id:'jami',name:'JAMI',days:Array.from({length:data.dayN},(_,i)=>total(data.blocks.map(b=>b.days[i]))),plan:sumPlans(data.blocks.map(b=>b.plan)),parts:data.blocks.length};
 const tables:Table[]=[jami,...data.blocks.map(b=>({id:b.id,name:b.name,days:b.days,plan:planFigures(b.plan),raw:b.plan,typed:b.typed}))];
 const shown=view==='all'?tables:tables.filter(t=>t.id===view);
 const monthName=language==='uz'?MONTHS_UZ[Number(month.slice(5,7))-1]+' '+month.slice(0,4):new Intl.DateTimeFormat(locale,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-15T00:00:00Z'));
 const fmt=(r:Row,v:number|null)=>v===null||!Number.isFinite(v)?'—':r.unit==='pct'?Math.round(v)+'%':r.unit==='usd'?'$'+(Math.abs(v)<100&&v%1?v.toFixed(1):money(Math.round(v))):money(Math.round(v));
 // the tiles and the funnel follow the chosen channel; JAMI when all channels or all reports are shown
 const focus=view!=='all'&&shown[0]?shown[0]:jami,fact=total(focus.days),fc=forecast(fact,data.gone,data.dayN);
 const save=(block:string,key:string,value:string)=>{setErr('');return act('rnpPlan',{month,block,key,value},setErr)};
 function exportFile(){
  const head=[tr('Показатель'),tr('План'),'Fakt','%','Prognoz',...Array.from({length:data.dayN},(_,i)=>String(i+1))];
  const sheets=shown.map(t=>{const f=total(t.days),p=forecast(f,data.gone,data.dayN);return {name:t.name.slice(0,30).replace(/[\\/?*[\]:]/g,' '),rows:[[t.name+' · '+monthName+(data.test?' · '+tr('Тестовые данные'):'')],head,...ROWS.map(r=>{const pv=r.get(t.plan,data.rate),fv=r.get(f,data.rate),d=done(r,fv,pv);return [r.label,pv===null?null:Math.round(pv*100)/100,fv===null?null:Math.round(fv*100)/100,d===null?null:Math.round(d),p?Math.round((r.get(p,data.rate)??0)*100)/100:null,...t.days.map((x,i)=>i<data.gone?Math.round((r.get(x,data.rate)??0)*100)/100:null)]})]}});
  const url=URL.createObjectURL(workbook(sheets)),a=document.createElement('a');a.href=url;a.download='NAMUNA-RNP-'+month+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 const tiles:[string,string][]=[['budget','Budget'],['leads','Lid soni'],['qual','Kval'],['came','Vizit'],['won','Zachislen'],['cac','CAC'],['romi','ROMI']];
 const funnel:[string,keyof Figures][]=[['Lid','leads'],['Kval','qual'],['Yozildi','booked'],['Vizit','came'],['Zachislen','won']];
 return <section className="crm-board-panel fb-panel rnp"><Head icon={Target} title="RNP" note={tr('реклама → заявки → визиты → зачисления, по каналам и по дням')}>
  <div className="rnp-month"><button aria-label={tr('Предыдущий месяц')} onClick={()=>setMonth(shiftMonth(month,-1))}><ChevronLeft size={16}/></button><b>{monthName}</b><button aria-label={tr('Следующий месяц')} onClick={()=>setMonth(shiftMonth(month,1))}><ChevronRight size={16}/></button>{month!==today.slice(0,7)&&<button onClick={()=>setMonth(today.slice(0,7))}>{tr('Этот месяц')}</button>}</div>
  <label className="rnp-pick"><span>{tr('Показать')}</span><select value={view} onChange={e=>setView(e.target.value)}>{tables.map(t=><option key={t.id} value={t.id}>{t.id==='jami'?'JAMI — '+tr('все каналы'):'↳ '+t.name}</option>)}<option value="all">{tr('Все отчёты сразу')}</option></select></label>
  <button onClick={exportFile}><Download size={16}/>Excel</button>
  {data.test&&<span className="rnp-test" title={tr('Цифры придуманы для примера. Когда включится таргет, здесь будут заявки CRM и введённый бюджет.')}><FlaskConical size={14}/>{tr('Тестовые данные')}</span>}</Head>
  {canPlan&&view==='jami'&&<p className="rnp-hint">{tr('План JAMI — сумма каналов. Чтобы записать план, выберите канал в «Показать» (или «Все отчёты сразу») и нажмите на жёлтую ячейку.')}</p>}
  {err&&<p className="crm-error">{tr(err)}</p>}
  {!data.gone&&<p className="crm-empty">{tr('Этот месяц ещё не начался')}{canPlan?' — '+tr('план можно записать заранее'):''}</p>}
  {data.gone>0&&<><div className="rnp-tiles">{tiles.map(([key,label])=>{const r=ROWS.find(x=>x.key===key)!,fv=r.get(fact,data.rate),pv=r.get(focus.plan,data.rate),pr=fc?r.get(fc,data.rate):null,d=done(r,pr??fv,pv);
   return <article key={key} className={tone(d)}><small>{label}</small><strong>{fmt(r,fv)}</strong><i><u style={{width:Math.min(100,d??0)+'%'}}/></i><span>{tr('план')} {fmt(r,pv)}{pr!==null&&<> · Prognoz {fmt(r,pr)}</>}</span></article>})}</div>
  <div className="rnp-funnel">{funnel.map(([label,k],i)=>{const v=fact[k],prev=i?fact[funnel[i-1][1]]:0;return <div key={k}>{i>0&&<em>{prev?Math.round(v/prev*100):0}%</em>}<span><small>{label}</small><b>{money(v)}</b></span></div>})}</div></>}
  {shown.map(t=><BlockTable key={t.id} t={t} gone={data.gone} dayN={data.dayN} rate={data.rate} month={month} today={today} fmt={fmt} save={canPlan&&t.raw?save:undefined}/>)}
  <p className="fb-tip">{tr('Жёлтые ячейки плана вводятся (бюджет, заявки, доли переходов, средний чек), серые — считаются из них. Prognoz — факт, растянутый на весь месяц.')}</p>
 </section>;
}

const tone=(d:number|null)=>d===null?'':d>=100?'good':d>=80?'mid':'bad';
function BlockTable({t,gone,dayN,rate,month,today,fmt,save}:{t:Table;gone:number;dayN:number;rate:number;month:string;today:string;fmt:(r:Row,v:number|null)=>string;save?:(block:string,key:string,value:string)=>Promise<boolean>}){
 const {tr}=useInterface(),f=total(t.days),p=forecast(f,gone,dayN);
 const wd=(i:number)=>new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7))-1,i+1)).getUTCDay();
 const todayIdx=today.slice(0,7)===month?Number(today.slice(8,10))-1:-1;
 return <article className="rnp-block"><h3>{t.name}{t.parts?<small> · {t.parts} {tr('каналов')} · {tr('план = сумма каналов')}</small>:null}</h3><div className="rnp-wrap"><table className="rnp-table nonum"><thead><tr><th className="rnp-name">{tr('Показатель')}</th><th>{tr('План')}</th><th>Fakt</th><th>%</th><th>Prognoz</th>
  {t.days.map((_,i)=><th key={i} className={(wd(i)===0?'sun ':'')+(i===todayIdx?'today':'')}>{i+1}<small>{tr(['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][wd(i)])}</small></th>)}</tr></thead>
  <tbody>{ROWS.map(r=>{const pv=r.get(t.plan,rate),fv=r.get(f,rate),pr=p?r.get(p,rate):null,d=done(r,pr??fv,pv);
   const spec=PLAN_KEYS.find(k=>k.row===r.key),edit=save&&spec&&t.raw;
   return <tr key={r.key} className={'u-'+r.unit}><th className="rnp-name">{r.label}</th>
    {edit?<PlanCell key={month+t.id+r.key} value={t.raw![spec!.key]} own={Boolean(t.typed?.includes(spec!.key))} unit={r.unit} save={v=>save!(t.id,spec!.key,v)} shown={fmt(r,pv)}/>
     :<td className={r.typed?'plan typed':'plan calc'} title={tr(r.typed?(t.parts?'Сумма планов каналов':'План вводится'):'План считается из введённых строк')}>{fmt(r,pv)}</td>}
    <td className="fact">{fmt(r,fv)}</td><td className={'done '+tone(d)}>{d===null?'—':Math.round(d)+'%'}</td><td className="prog">{pr===null?'—':fmt(r,pr)}</td>
    {t.days.map((x,i)=>{const v=i<gone&&!(r.key==='romi'&&!x.sales)?r.get(x,rate):null; /* a day without enrolment money has no ROMI of its own */return <td key={i} className={(i>=gone?'future ':'')+(wd(i)===0?'sun ':'')+(i===todayIdx?'today':'')}>{v===null||(r.unit!=='pct'&&!v)?'':fmt(r,v)}</td>})}</tr>})}</tbody></table></div></article>;
}

/** a typed plan cell: click (or Enter / F2 on it) to write, Enter or leaving the cell saves, Esc gives up; empty = the default again */
function PlanCell({value,own,unit,save,shown}:{value:number;own:boolean;unit:string;save:(v:string)=>Promise<boolean>;shown:string}){
 const {tr}=useInterface(),[text,setText]=useState<string|null>(null),[busy,setBusy]=useState(false);
 async function commit(){
  if(text===null)return;
  const v=text.replace(/\s/g,'').replace(',','.');
  if(v===String(value)){setText(null);return}
  setBusy(true);const ok=await save(v);setBusy(false);if(ok)setText(null);
 }
 const key=(e:KeyboardEvent<HTMLInputElement>)=>{if(e.key==='Enter'){e.preventDefault();void commit()}if(e.key==='Escape')setText(null)};
 const hint=tr(own?'Записано вручную. Пустое значение — вернуть план по умолчанию.':'План по умолчанию. Нажмите, чтобы записать свой.');
 return <td className={'plan typed edit'+(own?' own':'')} title={hint}>{text===null
  ?<button type="button" className="rnp-cell" onClick={()=>setText(String(value))}>{shown}</button>
  :<input autoFocus inputMode="decimal" aria-label={tr('План')} disabled={busy} value={text} onChange={e=>setText(e.target.value)} onKeyDown={key} onBlur={()=>void commit()} onFocus={e=>e.currentTarget.select()} placeholder={unit==='pct'?'%':''}/>}</td>;
}
