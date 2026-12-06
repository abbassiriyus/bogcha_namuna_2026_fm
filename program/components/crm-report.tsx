'use client';
import {useState} from 'react';
import {Download} from 'lucide-react';
import {useInterface} from '../lib/language';
import {blankCrm,directory,localNow,sources,stageNames,stages,type Stage} from '../lib/crm-data';
import {salesReport,type ReportLine} from '../lib/crm-report';
import {workbook} from '../lib/crm-excel';
import type {State} from '../lib/model';
import {SalesDialog} from './crm-forms';

export function SalesReport({s,finance,openLead}:{s:State;finance:boolean;openLead:(id:string)=>void}){
 const {tr,money}=useInterface(),now=localNow(),today=now.slice(0,10),crm=s.crm??blankCrm();
 const [range,setRange]=useState({start:today.slice(0,7)+'-01',end:today,cutoff:today,owner:'',group:'',source:''});
 const [from,setFrom]=useState<Stage>('fresh'),[to,setTo]=useState<Stage>('won'),[drill,setDrill]=useState<ReportLine|null>(null);
 const valid=Boolean(range.start&&range.end&&range.cutoff&&range.start<=range.end&&range.cutoff<=today);
 const change=(key:string,value:string)=>{setRange(old=>({...old,[key]:value}));setDrill(null)};
 const report=salesReport(s,{...range,nowLimit:range.cutoff===today?now:range.cutoff+'T23:59'},finance),transition=report.transition(from,to);
 const person=(id:string)=>tr(directory(s).find(p=>p.id===id)?.name??'—'),group=(id:string)=>s.groups.find(g=>g.id===id)?.name||'—';
 const shown=(m:ReportLine)=>m.value===null?'—':money(m.value)+(m.unit==='percent'?'%':m.unit==='sum'?' '+tr('сум'):'');
 const title=(s:string)=>s.split(' · ').map(tr).join(' · ');
 function exportFile(){
  const rows:(string|number|null)[][]=[[tr('Период'),range.start,range.end],[tr('Дата отчёта'),range.cutoff],[tr('Ответственный'),range.owner?person(range.owner):tr('Все')],[tr('Группа'),range.group?group(range.group):tr('Все')],[tr('Источник'),range.source?tr(range.source):tr('Все')],[],[tr('Показатель'),tr('Значение')]];
  for(const [group,items] of [['Показатели приёма',report.metrics],['Дошли до этапа',report.reached],['Открытые заявки по этапам',report.open],['Причины отказов',report.losses]] as const){rows.push([],[tr(group)]);for(const m of items)rows.push([title(m.label),m.unit==='percent'?shown(m):m.value])}
  rows.push([],[tr('Переход между этапами'),tr(stageNames[from]),tr(stageNames[to]),shown(transition)]);
  rows.push([],[tr('Источник'),tr('Обращения'),tr('Зачисления'),tr('С первой оплатой')]);for(const r of report.sources)rows.push([tr(r.source),r.total,r.won,r.paid]);
  const file=workbook([{name:tr('Отчёт'),rows},{name:tr('Заявки'),rows:[[tr('Ребёнок'),tr('Дата обращения'),tr('Источник'),tr('Ответственный'),tr('Группа')],...report.cohort.map(l=>[l.name||l.parent,l.created.replace('T',' '),tr(l.source),person(l.owner),group(l.groupId)])]}]);
  const url=URL.createObjectURL(file),link=document.createElement('a');link.href=url;link.download='NAMUNA-BABY-'+range.start+'_'+range.end+'.xlsx';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 function rows(items:ReportLine[]){return <div className="crm-report-lines">{items.map((m,i)=><button key={m.label+i} onClick={()=>setDrill(m)}><span>{title(m.label)}</span><strong>{shown(m)}</strong></button>)}</div>}
 return <section className="crm-analytics"><div className="crm-section-head"><h2>{tr('Отчёт руководителя')}</h2><button disabled={!valid} onClick={exportFile}><Download size={16}/>Excel</button></div>
 <div className="crm-filters crm-report-filters">{(['start','end','cutoff'] as const).map((key,i)=><label key={key}>{tr(['С даты','По дату','Дата отчёта'][i])}<input type="date" value={range[key]} max={key==='cutoff'?today:undefined} onChange={e=>change(key,e.target.value)}/></label>)}
 <label>{tr('Источник')}<select value={range.source} onChange={e=>change('source',e.target.value)}><option value="">{tr('Все')}</option>{sources.map(x=><option key={x} value={x}>{tr(x)}</option>)}</select></label>
 <label>{tr('Группа')}<select value={range.group} onChange={e=>change('group',e.target.value)}><option value="">{tr('Все')}</option>{s.groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
 <label>{tr('Ответственный')}<select value={range.owner} onChange={e=>change('owner',e.target.value)}><option value="">{tr('Все')}</option>{directory(s).filter(p=>p.sales).map(p=><option key={p.id} value={p.id}>{tr(p.name)}</option>)}</select></label></div>
 {!valid?<p className="crm-error">{tr('Проверьте период отчёта')}</p>:<>
 <div className="crm-report-grid"><article><h3>{tr('Показатели приёма')}</h3>{rows(report.metrics)}</article><article><h3>{tr('Дошли до этапа')}</h3>{rows(report.reached)}<h3>{tr('Переход между этапами')}</h3><div className="crm-inline">{[from,to].map((v,i)=><select key={i} aria-label={tr(i?'Конечный этап':'Начальный этап')} value={v} onChange={e=>(i?setTo:setFrom)(e.target.value as Stage)}>{stages.map(x=><option key={x} value={x}>{tr(stageNames[x])}</option>)}</select>)}</div>{rows([transition])}</article>
 <article><h3>{tr('Открытые заявки по этапам')}</h3>{rows(report.open)}</article><article><h3>{tr('Причины отказов')}</h3>{report.losses.length?rows(report.losses):<p>{tr('Отказов за этот период нет')}</p>}</article></div>
 <div className="crm-list"><h3>{tr('Источники заявок')}</h3><div className="tablewrap"><table><thead><tr>{['Источник','Обращения','Зачисления','С первой оплатой','Конверсия в зачисление'].map(x=><th key={x}>{tr(x)}</th>)}</tr></thead><tbody>{report.sources.map(r=><tr key={r.source}><td><button className="textbtn" onClick={()=>setDrill({label:r.source,ids:r.ids,value:r.total,unit:'count',kind:'leads'})}>{tr(r.source)}</button></td>{([[r.total,r.ids,'Обращения'],[r.won,r.wonIds,'Зачисления'],[r.paid,r.paidIds,'С первой оплатой'],[r.percent===null?'—':money(r.percent)+'%',r.wonIds,'Конверсия в зачисление']] as const).map(([value,ids,label])=><td key={label}><button className="textbtn" onClick={()=>setDrill({label:r.source+' · '+label,ids,value:null,unit:'count',kind:'leads'})}>{value}</button></td>)}</tr>)}</tbody></table></div></div></>}
 {drill&&<SalesDialog title={title(drill.label)} onClose={()=>setDrill(null)}><div className="crm-drill">{!drill.ids.length&&<p>{tr('Нет записей')}</p>}{drill.ids.map(id=>{
 const v=drill.kind==='visits'?crm.visits.find(x=>x.id===id):undefined, l=crm.leads.find(x=>x.id===(v?.leadId??id));
 if(drill.kind==='money'){const x=s.ledger.find(x=>x.id===id);return x&&<p key={id}>{x.date} · {tr(x.type==='refund'?'Возврат':'Оплата')} · {money(x.amount)} {tr('сум')} · {s.children.find(k=>k.id===x.childId)?.name}</p>}
 return l&&<button key={id} onClick={()=>{setDrill(null);openLead(l.id)}}>{l.name||l.parent||tr('Заявка')}{v?' · '+v.date+' '+v.time:''}</button>})}</div></SalesDialog>}</section>
}
