'use client';
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {Check, KeyRound, Pencil, Plus, ShieldCheck, UserRound, X} from 'lucide-react';
import {useInterface} from '../lib/language';
import {addableSections, coverageManagerRights, emptyBook, sections, type AccessRole, type Membership, type Rights, type Section} from '../lib/roles';
import type {Row,State} from '../lib/model';

// Ready-made role: runs the register and enrols children; corrections stay with the administrator.
const COVERAGE='Менеджер охвата';
type Action=(type:string,payload:Row,onFailure?:(message:string)=>void)=>Promise<boolean>;
type Editor={kind:'role';role?:AccessRole;preset?:{name:string;rights:Rights}}|{kind:'member';staff:Row;member?:Membership}|{kind:'delete';role:AccessRole}|{kind:'revoke';staff:Row};
function Dialog({title,busy,close,children}:{title:string;busy:boolean;close:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null),{tr}=useInterface();
  useEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close()},[]);
  return <dialog ref={ref} className="access-dialog" aria-labelledby="access-dialog-title" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <div className="access-dialog-head"><h2 id="access-dialog-title">{tr(title)}</h2><button type="button" disabled={busy} className="iconbtn" aria-label={tr('Закрыть')} onClick={close}><X size={19}/></button></div>{children}
  </dialog>;
}
function AccessEditor({editor,roles,groups,act,busy,close}:{editor:Editor;roles:AccessRole[];groups:Row[];act:Action;busy:boolean;close:()=>void}){
  const {tr}=useInterface(),editingRole=editor.kind==='role'?editor.role:undefined,member=editor.kind==='member'?editor.member:undefined;
  const preset=editor.kind==='role'?editor.preset:undefined;
  const [rights,setRights]=useState<Rights>({...(editingRole?.rights??preset?.rights)}),[saving,setSaving]=useState(false),[error,setError]=useState('');
  const pending=busy||saving;
  const title=editor.kind==='role'?(editingRole?'Изменить роль':'Создать роль'):editor.kind==='member'?(member?'Изменить доступ':'Назначить роль'):editor.kind==='delete'?'Удалить роль?':'Отозвать доступ?';
  const submitLabel=editor.kind==='delete'?'Удалить роль':editor.kind==='revoke'?'Отозвать доступ':'Сохранить';
  function select(id:Section,value:string){setRights(old=>{const next={...old};if(value==='view'||value==='edit'||value==='add')next[id]=value;else delete next[id];return next;});}
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(pending)return;
    const data=new FormData(event.currentTarget);setSaving(true);setError('');
    let ok=false;
    try{
      if(editor.kind==='role')ok=await act('role.save',{roleId:editingRole?.id,name:data.get('name'),rights},setError);
      if(editor.kind==='member')ok=await act('member.save',{staffId:editor.staff.id,email:data.get('email'),roleId:data.get('role'),groupIds:data.getAll('groups').length||member?.groupIds!==undefined?data.getAll('groups'):undefined},setError);
      if(editor.kind==='delete')ok=await act('role.remove',{roleId:editor.role.id},setError);
      if(editor.kind==='revoke')ok=await act('member.revoke',{staffId:editor.staff.id},setError);
    }finally{setSaving(false);}
    if(ok)close();
  }
  return <Dialog title={title} busy={pending} close={close}><form onSubmit={save}>
    <div className="access-dialog-body">
      {editor.kind==='role'&&<>
        <label className="access-field">{tr('Название роли')}<input name="name" type="text" required maxLength={60} defaultValue={editingRole?.name??(preset?tr(preset.name):'')} placeholder={tr('Например, воспитатель')} autoFocus/></label>
        <h3 className="access-rights-title">{tr('Права по разделам')}</h3>
        <div className="access-rules">{sections.map(section=><label className="access-rule" key={section.id}>
          <span><strong>{tr(section.title)}</strong><small>{tr(section.detail)}</small></span>
          <select disabled={pending} aria-label={tr(section.title)} value={rights[section.id]??'none'} onChange={e=>select(section.id,e.target.value)}>
            <option value="none">{tr('Нет доступа')}</option><option value="view">{tr('Только просмотр')}</option>
            {addableSections.includes(section.id)&&<option value="add">{tr('Только внесение, без изменения')}</option>}
            {!['reports','margin','crmReports','calls'].includes(section.id)&&<option value="edit">{tr('Просмотр и изменение')}</option>}
          </select></label>)}</div>
      </>}
      {editor.kind==='member'&&<>
        <p className="access-person"><UserRound size={18}/><strong>{editor.staff.name}</strong></p>
        <label className="access-field">{tr('Email аккаунта ChatGPT')}<input name="email" type="email" autoComplete="off" required maxLength={254} defaultValue={member?.email??''} autoFocus/></label>
        <label className="access-field">{tr('Роль сотрудника')}<select name="role" required defaultValue={member?.roleId??''}><option value="" disabled>{tr('Выберите роль')}</option>{roles.map(r=><option key={r.id} value={r.id}>{r.id.startsWith('demo-')?tr(r.name):r.name}</option>)}</select></label>
        <fieldset className="crm-group-assign"><legend>{tr('Закреплённые группы')}</legend>{groups.map(g=><label key={g.id}><input type="checkbox" name="groups" value={g.id} defaultChecked={member?.groupIds?.includes(g.id)}/>{g.name}</label>)}<small>{tr('Воспитатель видит только назначенные группы и визиты.')}</small></fieldset>
        <p className="hint muted">{tr('Сотрудник откроет NAMUNA BABY и войдёт в ChatGPT с указанным email.')}</p>
      </>}
      {editor.kind==='delete'&&<p><strong>{tr(editor.role.name)}</strong><br/>{tr('Роль будет удалена из списка доступных для назначения.')}</p>}
      {editor.kind==='revoke'&&<p><strong>{editor.staff.name}</strong><br/>{tr('Сотрудник потеряет доступ к рабочей базе сада.')}</p>}
      {error&&<p role="alert" className="debttext">{tr(error)}</p>}
    </div>
    <div className="access-dialog-footer"><button type="button" onClick={close} disabled={pending}>{tr('Отмена')}</button><button className="primary" type="submit" disabled={pending}>{editor.kind==='role'||editor.kind==='member'?<Check size={16}/>:null}{tr(submitLabel)}</button></div>
  </form></Dialog>;
}
export function RoleManager({state,act,busy,onStaff}:{state:State;act:Action;busy:boolean;onStaff:()=>void}){
  const {tr}=useInterface(),book=state.access??emptyBook();
  const [tab,setTab]=useState<'roles'|'members'>('roles'),[editor,setEditor]=useState<Editor|null>(null);
  const staff=state.staff.filter(s=>s.status==='Работает'||book.members.some(m=>m.staffId===s.id));
  const roleLabel=(r:AccessRole)=>r.id.startsWith('demo-')?tr(r.name):r.name;
  return <div className="access-page"><div className="pagehead"><div><h1>{tr('Роли и права')}</h1><p>{tr('Только администратор определяет права и назначает роли сотрудникам.')}</p></div>
    <div className="actions">{!book.roles.some(r=>[COVERAGE,tr(COVERAGE)].includes(r.name))&&<button onClick={()=>setEditor({kind:'role',preset:{name:COVERAGE,rights:coverageManagerRights}})}><Plus size={17}/>{tr(COVERAGE)}</button>}
    <button className="primary" onClick={()=>setEditor({kind:'role'})}><Plus size={17}/>{tr('Создать роль')}</button></div></div>
    <section className="panel access-panel">
      <div className="access-tabs" role="group" aria-label={tr('Управление доступом')}><button aria-pressed={tab==='roles'} onClick={()=>setTab('roles')}><ShieldCheck size={17}/>{tr('Роли')}</button><button aria-pressed={tab==='members'} onClick={()=>setTab('members')}><UserRound size={17}/>{tr('Доступ сотрудников')}</button></div>
      {tab==='roles'?<>
        <div className="access-owner"><span className="access-emblem"><ShieldCheck size={22}/></span><div><h3>{tr('Администратор')}</h3><p>{tr('Владелец сада имеет доступ ко всем разделам и управлению ролями.')}</p></div></div>
        {book.roles.map(role=>{const count=book.members.filter(m=>m.roleId===role.id).length;return <article className="access-row" key={role.id}>
          <div><h3>{roleLabel(role)}</h3><p>{tr('Назначено сотрудникам')} · {count}</p><div className="access-tags">{sections.filter(s=>role.rights[s.id]).map(s=><span key={s.id}>{tr(s.title)} · {tr(role.rights[s.id]==='edit'?'Изменение':role.rights[s.id]==='add'?'Только внесение':'Просмотр')}</span>)}{!Object.keys(role.rights).length&&<small>{tr('Нет доступных разделов')}</small>}</div></div>
          <div className="actions"><button aria-label={tr('Изменить роль')+' · '+roleLabel(role)} onClick={()=>setEditor({kind:'role',role})}><Pencil size={14}/>{tr('Изменить')}</button>{!count&&<button className="textbtn" onClick={()=>setEditor({kind:'delete',role})}>{tr('Удалить роль')}</button>}</div>
        </article>})}
        {!book.roles.length&&<div className="access-empty"><KeyRound size={22}/><h3>{tr('Создайте первую роль для сотрудников')}</h3><p>{tr('Выберите, какие разделы сотрудник сможет просматривать и изменять.')}</p></div>}
      </>:<>
        {!book.roles.length&&<div className="info">{tr('Сначала создайте роль, затем назначьте её сотруднику.')}</div>}
        {staff.map(person=>{const member=book.members.find(m=>m.staffId===person.id),role=book.roles.find(r=>r.id===member?.roleId);return <article className="access-row" key={person.id}>
          <div><h3>{person.name}</h3><p>{member?member.email:tr('Доступ не назначен')}</p>{role&&<div className="access-tags"><span>{roleLabel(role)}</span><span>{tr(member?.userId?'Доступ активен':'Ожидает первого входа')}</span></div>}</div>
          <div className="actions">{person.status==='Работает'&&<button disabled={!book.roles.length} onClick={()=>setEditor({kind:'member',staff:person,member})}><KeyRound size={14}/>{tr(member?'Изменить доступ':'Назначить роль')}</button>}
          {member&&<button className="textbtn" onClick={()=>setEditor({kind:'revoke',staff:person})}>{tr('Отозвать доступ')}</button>}</div></article>})}
        {!staff.length&&<div className="access-empty"><UserRound size={22}/><h3>{tr('Добавьте сотрудника для назначения роли')}</h3><button onClick={onStaff}>{tr('Перейти к сотрудникам')}</button></div>}
      </>}
    </section>{editor&&<AccessEditor editor={editor} roles={book.roles} groups={state.groups} act={act} busy={busy} close={()=>setEditor(null)}/>}</div>;
}
