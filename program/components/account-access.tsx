'use client';
import {ArrowUpRight,FileText,KeyRound} from 'lucide-react';
import {LanguageSwitch,useInterface} from '../lib/language';
import {mayOpen,mayRead,sections,type Viewer} from '../lib/roles';
import type {State} from '../lib/model';
export function AccessGate({ready,error,status,openDemo,retry,requested}:{ready:boolean;error:string;status:number;openDemo:()=>void;retry:()=>void;requested:string}){
  const {language,tr}=useInterface();
  const returnTo='/'+(language==='uz'?'?lang=uz':'')+(requested==='home'?'':'#'+requested);
  const title=!ready?'Открываем сад…':status===403?'Доступ ещё не назначен':status===401?'Вход в NAMUNA BABY':'Не удалось открыть рабочую базу';
  return <main className="access-gate"><header><img src="/namuna-logo.png" alt="NAMUNA BABY"/><LanguageSwitch/></header>
    <section className="panel"><span className="access-gate-icon"><KeyRound size={22}/></span><h1>{tr(title)}</h1>
    {ready&&<><p>{tr(status===403?'Администратор сада назначает роль по email вашего аккаунта ChatGPT. После назначения нажмите «Повторить».':status===401?'Войдите с аккаунтом ChatGPT, которому предоставлен доступ к саду.':error)}</p>
    <div className="actions">{status===401?<a className="primary" href={'/signin-with-chatgpt?return_to='+encodeURIComponent(returnTo)} target="_top">{tr('Войти')}</a>:<button className="primary" onClick={retry}>{tr('Повторить')}</button>}<button onClick={openDemo}>{tr('Посмотреть демо')}</button></div></>}</section></main>;
}
export function StaffHome({viewer,go}:{viewer:Viewer;go:(page:string)=>void}){
  const {tr}=useInterface();
  return <div className="staff-home"><div className="pagehead"><div><h1>{tr('Мои разделы')}</h1><p>{tr(viewer.name)} · {tr(viewer.roleName)}</p></div></div>
    <div className="cards">{sections.filter(s=>s.id==='crm'?mayOpen(viewer,'crm'):!s.id.startsWith('crm')&&s.id!=='calls'&&mayRead(viewer,s.id)).map(s=><button key={s.id} onClick={()=>go(s.id)}><strong>{tr(s.title)}</strong><ArrowUpRight size={15}/></button>)}</div>
    {!Object.keys(viewer.rights).length&&<div className="info">{tr('Администратор пока не открыл разделы для вашей роли.')}</div>}</div>;
}
export function StaffReports({state,month,setMonth}:{state:State;month:string;setMonth:(m:string)=>void}){
  const {tr,money}=useInterface(),m=state.summaries?.[month]??{charged:0,received:0,spent:0,present:0,absent:0};
  return <><div className="pagehead"><div><h1>{tr('Отчёты')}</h1><p>{tr('Сводные суммы и посещаемость за месяц')}</p></div><div className="actions"><input aria-label={tr('Месяц отчёта')} type="month" value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value)}}/><button onClick={()=>window.print()}><FileText size={16}/>{tr('Печать / PDF')}</button></div></div>
    <div className="metricrow">{[[tr('Начислено за месяц'),m.charged],[tr('Оплачено за месяц'),m.received],[tr('Выплаты за месяц'),m.spent]].map(([name,value])=><div key={name}><span>{name}</span><strong>{money(Number(value))} <small>{tr('сум')}</small></strong></div>)}</div>
    <section className="panel"><div className="panelhead"><h3>{tr('Посещаемость за месяц')}</h3></div><div className="menubody"><p>{tr('Посещений')} · <strong>{money(m.present)}</strong></p><p>{tr('Пропусков')} · <strong>{money(m.absent)}</strong></p></div></section></>;
}
