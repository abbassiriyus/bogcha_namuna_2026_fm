'use client';
// The owner's window of all logins: who signs in with which login, their role, a new password, a new login, removal.
// Logins and passwords live in the sign-in service of the server (/account/*); roles and employees in the base.
import {useEffect, useState, type FormEvent} from 'react';
import {KeyRound, Plus, RefreshCw, Trash2, UserRound} from 'lucide-react';
import {useInterface} from '../lib/language';
import type {Row, State} from '../lib/model';

type Login = {login: string; owner: boolean; email: string};
type Act = (type: string, payload: Row, onFailure?: (message: string) => void) => Promise<boolean>;
type Dialog = {kind: 'new'} | {kind: 'password'; user: Login} | {kind: 'remove'; user: Login} | {kind: 'done'; login: string; password: string; self?: boolean};

async function call(path: string, body?: Row) {
  const r = await fetch('/account/' + path, body
    ? {method: 'POST', headers: {'content-type': 'application/json', 'x-namuna-account': '1'}, body: JSON.stringify(body), credentials: 'same-origin'}
    : {headers: {'x-namuna-account': '1'}, credentials: 'same-origin', cache: 'no-store'});
  let data: Row = {};
  try { data = await r.json(); } catch {}
  if (!r.ok) throw new Error(data.error || (r.status === 404 ? 'Управление логинами доступно только на сервере сада' : 'Ошибка ' + r.status));
  return data;
}
// 4 easy digits (the owner's choice); the sign-in service closes a login for a day after 15 wrong passwords.
const weakPassword = (p: string) => /^(\d)\1{3}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p) || /^(\d\d)\1$/.test(p) || /^(19|20)/.test(p);
const newPassword = (): string => { const p = String(Math.floor(Math.random() * 10000)).padStart(4, '0'); return weakPassword(p) ? newPassword() : p; };

export function LoginManager({state, act, busy}: {state: State; act: Act; busy: boolean}) {
  const {tr} = useInterface();
  const [users, setUsers] = useState<Login[] | null>(null);
  const [domain, setDomain] = useState('');
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [working, setWorking] = useState(false);
  const book = state.access ?? {roles: [], members: []};
  async function load() {
    setError('');
    try { const d = await call('users'); setUsers(d.users); setDomain(d.domain); } catch (e) { setUsers([]); setError((e as Error).message); }
  }
  useEffect(() => { void load(); }, []);
  const memberOf = (u: Login) => book.members.find(m => m.email === u.email);
  const staffOf = (u: Login) => { const m = memberOf(u); return m && state.staff.find(x => x.id === m.staffId); };
  const roleOf = (u: Login) => { const m = memberOf(u); return m && book.roles.find(r => r.id === m.roleId); };
  const freeStaff = state.staff.filter(x => x.status === 'Работает' && !book.members.some(m => m.staffId === x.id));

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dialog || working) return;
    const f = new FormData(e.currentTarget), get = (k: string) => String(f.get(k) ?? '').trim();
    setWorking(true); setError('');
    try {
      if (dialog.kind === 'new') {
        const login = get('login').toLowerCase(), password = get('password');
        const roleId = get('role');
        let staffId = get('staff');
        await call('users', {login, password});
        if (roleId) {
          if (staffId === 'new') {
            staffId = crypto.randomUUID();
            const ok = await act('save', {entity: 'staff', row: {id: staffId, name: get('name') || login, role: get('position') || 'Другой сотрудник', phone: '', salary: 0, schedule: '08:00–18:00', status: 'Работает'}}, setError);
            if (!ok) throw new Error(tr('Логин создан, но карточку сотрудника сохранить не удалось'));
          }
          if (staffId) {
            const ok = await act('member.save', {staffId, email: `${login}@${domain}`, roleId}, setError);
            if (!ok) throw new Error(tr('Логин создан, но роль назначить не удалось'));
          }
        }
        setDialog({kind: 'done', login, password});
      } else if (dialog.kind === 'password') {
        const password = get('password');
        const d = await call('password', {login: dialog.user.login, password});
        setDialog({kind: 'done', login: dialog.user.login, password, self: d.self});
      } else if (dialog.kind === 'remove') {
        await call('remove', {login: dialog.user.login});
        const m = memberOf(dialog.user);
        if (m) await act('member.revoke', {staffId: m.staffId}, setError);
        setDialog(null);
      }
      await load();
    } catch (err) { setError((err as Error).message); } finally { setWorking(false); }
  }

  return <section className="panel logins">
    <div className="panelhead"><div><h3><KeyRound size={18}/> {tr('Логины и пароли')}</h3><p>{tr('Все, кто входит в систему: логин, сотрудник, роль. Владелец может задать новый пароль.')}</p></div>
      <div className="actions"><button type="button" onClick={load} aria-label={tr('Обновить')}><RefreshCw size={15}/></button>{domain && <button className="primary" type="button" onClick={() => { setError(''); setDialog({kind: 'new'}); }}><Plus size={16}/>{tr('Новый логин')}</button>}</div></div>
    {error && !dialog && <p className="debttext logins-error" role="alert">{tr(error)}</p>}
    {users === null ? <p className="hint muted">{tr('Загрузка…')}</p> : users.length > 0 && <div className="tablewrap"><table><thead><tr><th>{tr('Логин')}</th><th>{tr('Сотрудник')}</th><th>{tr('Роль')}</th><th></th></tr></thead>
      <tbody>{users.map(u => <tr key={u.login}>
        <td><strong>{u.login}</strong>{u.owner && <small>{tr('Владелец сада')}</small>}</td>
        <td>{u.owner ? '—' : staffOf(u)?.name ?? <small className="muted">{tr('не назначен')}</small>}</td>
        <td>{u.owner ? tr('Все разделы') : roleOf(u) ? tr(roleOf(u)!.name) : <small className="muted">{tr('нет роли')}</small>}</td>
        <td className="rowactions"><button type="button" onClick={() => { setError(''); setDialog({kind: 'password', user: u}); }}><KeyRound size={14}/>{tr('Новый пароль')}</button>
          {!u.owner && <button type="button" className="iconbtn" aria-label={tr('Удалить логин')} title={tr('Удалить логин')} onClick={() => { setError(''); setDialog({kind: 'remove', user: u}); }}><Trash2 size={15}/></button>}</td>
      </tr>)}</tbody></table></div>}
    {dialog && <div className="overlay" onClick={e => { if (e.target === e.currentTarget && !working) setDialog(null); }}><section className="modal" role="dialog" aria-modal="true">
      <div className="modalbar"><button type="button" className="close iconbtn" onClick={() => setDialog(null)} aria-label={tr('Закрыть')}>✕</button></div>
      {dialog.kind === 'done' ? <>
        <h2>{tr('Готово')}</h2>
        <div className="logincard"><p>{tr('Логин')}: <strong>{dialog.login}</strong></p><p>{tr('Пароль')}: <strong>{dialog.password}</strong></p></div>
        <p className="hint">{tr('Передайте логин и пароль сотруднику. Пароль больше нигде не показывается.')}</p>
        {dialog.self && <p className="debttext">{tr('Вы изменили свой пароль: войдите заново с новым паролем.')}</p>}
        <div className="modalfooter">{dialog.self ? <a className="primary button" href="/logout">{tr('Войти заново')}</a> : <button className="primary" type="button" onClick={() => setDialog(null)}>{tr('Закрыть')}</button>}</div>
      </> : <form onSubmit={submit}>
        <h2>{tr(dialog.kind === 'new' ? 'Новый логин' : dialog.kind === 'password' ? 'Новый пароль' : 'Удалить логин?')}</h2>
        {dialog.kind !== 'new' && <p className="access-person"><UserRound size={18}/><strong>{dialog.user.login}</strong>{staffOf(dialog.user) ? ' · ' + staffOf(dialog.user)!.name : ''}</p>}
        <div className="formgrid">
          {dialog.kind === 'new' && <label>{tr('Логин')}<span className="required"> *</span><input name="login" required pattern="[a-zA-Z][a-zA-Z0-9_.\-]{2,30}" autoComplete="off" placeholder="hamshira" autoFocus/></label>}
          {dialog.kind !== 'remove' && <label>{tr('Пароль')}<span className="required"> *</span><input name="password" required minLength={4} maxLength={100} defaultValue={newPassword()} autoComplete="new-password"/></label>}
          {dialog.kind === 'new' && <>
            <label>{tr('Роль')}<select name="role" defaultValue=""><option value="">{tr('Без роли (назначить позже)')}</option>{book.roles.map(r => <option key={r.id} value={r.id}>{tr(r.name)}</option>)}</select></label>
            <label>{tr('Сотрудник')}<select name="staff" defaultValue="new"><option value="new">{tr('Новая карточка сотрудника')}</option>{freeStaff.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label>{tr('ФИО (для новой карточки)')}<input name="name" maxLength={120}/></label>
            <label>{tr('Должность')}<select name="position" defaultValue="Медсестра">{['Медсестра', 'Воспитатель', 'Помощник воспитателя', 'Администратор', 'Бухгалтер', 'Повар', 'Другой сотрудник'].map(t => <option key={t} value={t}>{tr(t)}</option>)}</select></label>
          </>}
        </div>
        {dialog.kind === 'password' && <p className="hint muted">{tr('Старый пароль перестанет работать, сотрудник выйдет из системы на всех устройствах.')}</p>}
        {dialog.kind === 'remove' && <p className="hint">{tr('Этот логин больше не сможет войти, доступ сотрудника будет отозван.')}</p>}
        {error && <p className="debttext" role="alert">{tr(error)}</p>}
        <div className="modalfooter"><button type="button" onClick={() => setDialog(null)}>{tr('Отмена')}</button><button className="primary" disabled={working || busy} type="submit">{tr(working ? 'Сохраняем…' : dialog.kind === 'remove' ? 'Удалить' : 'Сохранить')}</button></div>
      </form>}
    </section></div>}
  </section>;
}
