'use client';
// The first screen after signing in: the parts of the program — CRM, audio analytics, management and, the last one, the
// children's IQ games (user 25.12: «CRM, analitika, boshqaruv oxiriga katta modul qo'sh»), and the margin of the groups
// (user 26.12: «u ham bitta marja degan katta modul bo'ladi»).
import {AudioLines,Brain,ChevronRight,ContactRound,LayoutDashboard,TrendingUp} from 'lucide-react';
import {useInterface} from '../lib/language';
import {mayOpen,mayRead,sections,type Viewer} from '../lib/roles';

export type ModuleId='crm'|'audio'|'manage'|'iq'|'margin';
export const moduleOf=(page:string):ModuleId=>page==='crm'?'crm':page==='calls'?'audio':page==='iq'?'iq':page==='margin'?'margin':'manage';
export const modulePage={crm:'crm',audio:'calls',manage:'home',iq:'iq',margin:'margin'} as const;
export const moduleTitle={crm:'CRM',audio:'Аудио-аналитика',manage:'Управление',iq:'IQ игры',margin:'Маржа'} as const;
/** The parts this person may open, in the order of the cards. */
export function modulesFor(v:Viewer):ModuleId[]{
 const out:ModuleId[]=[];
 if(mayOpen(v,'crm'))out.push('crm');
 if(mayOpen(v,'calls'))out.push('audio');
 if(v.kind==='admin'||sections.some(s=>!s.id.startsWith('crm')&&s.id!=='calls'&&s.id!=='iq'&&s.id!=='margin'&&mayRead(v,s.id)))out.push('manage');
 if(mayOpen(v,'iq'))out.push('iq');
 if(mayOpen(v,'margin'))out.push('margin');
 return out;
}
const cards={
 crm:{Icon:ContactRound,text:'Заявки родителей, задачи, визиты и зачисление детей'},
 audio:{Icon:AudioLines,text:'Звонки, записи разговоров, оценки сотрудников и спрос'},
 manage:{Icon:LayoutDashboard,text:'Дети и группы, посещаемость, оплата, касса, склад, сотрудники'},
 iq:{Icon:Brain,text:'Развивающие игры для детей: память, скорость, внимание, логика; IQ-индекс и аналитика'},
 margin:{Icon:TrendingUp,text:'Доход и расходы каждой группы по дням: питание, зарплата, аренда, коммунальные'},
} as const;
export function StartScreen({modules,viewer,go}:{modules:ModuleId[];viewer:Viewer;go:(page:string)=>void}){
 const {tr}=useInterface();
 return <div className="startscreen"><img src="/namuna-logo.png" alt="Namuna Baby" width="1772" height="945"/>
  <h1>{tr('Выберите раздел')}</h1><p>{viewer.kind==='admin'?tr('Владелец сада'):tr(viewer.name)+' · '+tr(viewer.roleName)}</p>
  <div className="startcards">{modules.map(id=>{const {Icon,text}=cards[id];return <button key={id} className={'startcard '+id} onClick={()=>go(modulePage[id])}>
   <span className="starticon"><Icon size={30}/></span><strong>{tr(moduleTitle[id])}</strong><small>{tr(text)}</small><em>{tr('Открыть')}<ChevronRight size={15}/></em></button>})}</div></div>;
}
