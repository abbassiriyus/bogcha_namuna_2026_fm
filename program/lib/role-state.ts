import {balancesByPaymentMethod, demo, empty, isPresent, netCharges, paymentMethodList, reduce, type Row, type State} from './model.ts';
import {actionAllowed, addableSections, coverageManagerRights, emptyBook, ledgerSection, mayRead, mayWrite, normalizeEmail, productSection, sections, type MonthlySummary, type Rights, type Viewer} from './roles.ts';

import {addSalesDemo} from './crm-demo.ts';
import {marginFacts} from './margin.ts';
import {crmScope,rosterScope,scopedCoreAllowed,applyAttendance} from './crm-access.ts';
import {mutateCrm,applyLedgerLinks} from './crm-actions.ts';
import {calendarRows,localNow} from './crm-data.ts';

export class AccessDenied extends Error {
  constructor(){super('Недостаточно прав для этого действия');}
}
function check(ok:unknown, message:string):asserts ok {if(!ok) throw new Error(message);}
function parseRights(value:unknown):Rights {
  check(value && typeof value==='object' && !Array.isArray(value),'Проверьте права роли');
  const rights:Rights={};
  for(const [key,level] of Object.entries(value)){
    const section=sections.find(s=>s.id===key);
    check(section && (level==='view'||level==='edit'||(level==='add'&&addableSections.includes(section.id))) && !(['reports','margin','crmReports','calls'].includes(section.id) && level==='edit'),'Проверьте права роли');
    rights[section.id]=level;
  }
  return rights;
}
export const accessActions=['role.save','role.remove','member.save','member.revoke'];
function changeAccess(state:State,action:Row,actor:string,ownerEmail:string) {
  const next=structuredClone(state),book=next.access??=emptyBook(),p=action.payload??{};
  check(typeof action.id==='string'&&action.id.length>5&&action.id.length<=100,'Некорректный идентификатор');
  if(state.audit.some(e=>e.id===action.id))return next;
  if(action.type==='role.save'){
    check(typeof p.name==='string','Укажите название роли');
    const name=p.name.trim().replace(/\s+/g,' '), key=name.toLowerCase();
    check(name.length>0&&name.length<=60,'Укажите название роли длиной до 60 символов');
    check(!['администратор','administrator','admin'].includes(key),'Это название зарезервировано для администратора');
    const existing=book.roles.find(r=>r.id===p.roleId);
    if(p.roleId)check(existing,'Роль не найдена');
    check(!book.roles.some(r=>r.id!==existing?.id && r.name.toLowerCase()===key),'Роль с таким названием уже есть');
    const role={id:existing?.id??action.id,name,rights:parseRights(p.rights)};
    if(existing)book.roles[book.roles.indexOf(existing)]=role; else book.roles.push(role);
  }else if(action.type==='role.remove'){
    check(book.roles.some(r=>r.id===p.roleId),'Роль не найдена');
    check(!book.members.some(m=>m.roleId===p.roleId),'Сначала смените роль у назначенных сотрудников');
    book.roles=book.roles.filter(r=>r.id!==p.roleId);
  }else if(action.type==='member.save'){
    check(next.staff.some(s=>s.id===p.staffId&&s.status==='Работает'),'Выберите работающего сотрудника');
    check(book.roles.some(r=>r.id===p.roleId),'Выберите роль сотрудника');
    const email=typeof p.email==='string'?normalizeEmail(p.email):'';
    check(email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Введите email аккаунта ChatGPT');
    check(email!==normalizeEmail(ownerEmail),'У владельца уже есть права администратора');
    check(!book.members.some(m=>m.email===email && m.staffId!==p.staffId),'Этот email уже назначен другому сотруднику');
    const prior=book.members.find(m=>m.staffId===p.staffId);
    const groupIds=p.groupIds===undefined?prior?.groupIds:p.groupIds;
    check(groupIds===undefined||(Array.isArray(groupIds)&&groupIds.every((id:unknown)=>next.groups.some(g=>g.id===id))),'Выберите группы сотрудника');
    const member={staffId:p.staffId,email,roleId:p.roleId,...(groupIds===undefined?{}:{groupIds:[...new Set<string>(groupIds)]}),...(prior?.email===email&&prior.userId?{userId:prior.userId}:{})};
    if(prior)book.members[book.members.indexOf(prior)]=member; else book.members.push(member);
  }else{
    check(book.members.some(m=>m.staffId===p.staffId),'Доступ сотрудника не найден');
    book.members=book.members.filter(m=>m.staffId!==p.staffId);
  }
  next.audit.unshift({id:action.id,date:new Date().toISOString(),actor,type:action.type,detail:JSON.stringify(p)});
  return next;
}
// A viewer with "add" rights on attendance records each fact once: a mark on an unmarked day,
// and today's arrival or departure at the server's clock. Any correction needs edit rights.
function appendOnly(state:State,viewer:Viewer,action:Row):Row {
  if(!['attendance','arrival'].includes(action.type)||mayWrite(viewer,'attendance'))return action;
  const p=action.payload??{};
  if(state.audit.some(e=>e.id===action.id))return action;
  if(action.type==='arrival'){
    const now=localNow();
    check(p.date===now.slice(0,10),'Приход и уход отмечаются только за сегодня');
    const mark=state.attendance.find(a=>a.childId===p.childId&&a.date===p.date);
    if(p.kind==='arrived')check(!mark||(mark.status==='Присутствует'&&!mark.arrived),'Отметка уже внесена. Изменить её может администратор.');
    else check(mark?.status==='Присутствует'&&!mark.left,'Время ухода уже внесено. Изменить его может администратор.');
    return {...action,payload:{...p,time:now.slice(11)}};
  }
  check(typeof p.date==='string'&&Array.isArray(p.children)&&p.status!=='Не отмечен','Отметка уже внесена. Изменить её может администратор.');
  const marks=calendarRows(state,p.date.slice(0,7)).attendance;
  for(const id of p.children){
    if(p.keepTrialDays&&p.status==='Присутствует'&&marks.some(a=>a.childId===id&&a.date===p.date&&a.status==='Пробный день'))continue;
    check(!marks.some(a=>a.childId===id&&a.date===p.date),'Отметка уже внесена. Изменить её может администратор.');
  }
  return action;
}
export function applyAction(state:State,viewer:Viewer,input:Row,actor:string,ownerEmail:string) {
  if(!input || !actionAllowed(state,viewer,input)||!scopedCoreAllowed(state,viewer,input))throw new AccessDenied();
  const action=appendOnly(state,viewer,input);
  const next=accessActions.includes(action.type)?changeAccess(state,action,actor,ownerEmail)
    : action.type.startsWith('crm.')?mutateCrm(state,viewer,action,actor)
    : action.type==='attendance'?applyAttendance(state,viewer,action,actor):reduce(state,action,actor);
  if(!state.audit.some(e=>e.id===action.id))applyLedgerLinks(next,action);
  if(next.audit[0]?.id===action.id && !state.audit.some(e=>e.id===action.id)){
    next.audit[0].actorLabel=viewer.name;
    if(action.type==='save'&&action.payload.entity==='staff'&&action.payload.row.status!=='Работает' && next.access){
      next.access.members=next.access.members.filter(m=>m.staffId!==action.payload.row.id);
    }
  }
  return next;
}
function pick(row:Row, keys:string[]) {
  return Object.fromEntries(keys.filter(k=>row[k]!==undefined).map(k=>[k,row[k]]));
}
export function reportSummaries(state:State) {
  const months:Record<string,MonthlySummary>={};
  const forDate=(date:string)=>months[date.slice(0,7)]??={charged:0,received:0,spent:0,present:0,absent:0};
  for(const line of state.ledger){
    if(line.void)continue;
    const summary=forDate(line.date);
    summary.charged+=netCharges([line]);
    if(line.type==='payment') summary.received+=line.amount;
    if(['expense','salarypay','refund'].includes(line.type)) summary.spent+=line.amount;
  }
  for(const mark of state.attendance){
    if(mark.status==='Не отмечен')continue;
    const summary=forDate(mark.date);
    if(isPresent(mark.status)) summary.present++; else summary.absent++;
  }
  return months;
}
export function visibleState(source:State,viewer:Viewer):State {
  if(viewer.kind==='admin')return source;
  const result=empty();
  if(viewer.kind!=='staff')return result;
  const read=(key:string)=>mayRead(viewer,key);
  result.settings={name:source.settings.name,...(read('finance')&&source.settings.billing?{billing:source.settings.billing}:{}),...(read('finance')&&source.settings.billingDays?{billingDays:source.settings.billingDays}:{})};
  if(read('groups')){
    result.groups=source.groups;
    result.groupSizes=Object.fromEntries(source.groups.map(g=>[g.id,source.children.filter(c=>c.groupId===g.id && c.status==='Посещает').length]));
  }else if(read('children')||read('attendance')||read('finance')||read('health')||read('cash')||read('iq')||read('margin')){
    result.groups=source.groups.map(g=>pick(g,['id','name']));
  }
  if(read('children'))result.children=source.children;
  else if(read('attendance')||read('finance')||read('food')||read('health')||read('cash')||read('iq')){
    const roster=read('attendance')||read('finance')||read('health')||read('cash')||read('iq')?source.children:source.children.filter(c=>c.status==='Посещает'&&c.allergy);
    const keys=['id','name','status'];
    if(read('attendance')||read('finance')||read('health')||read('cash')||read('iq')) keys.push('start','groupId');
    if(read('iq')) keys.push('birth'); // the games' level follows the age
    if(read('finance')||read('cash')) keys.push('parent','phone','plan','fee','discount');
    if(read('food')) keys.push('allergy');
    result.children=roster.map(c=>pick(c,keys));
  }
  if(read('attendance'))result.attendance=source.attendance;
  if(read('food')){
    result.menus=source.menus;
    const counts:Record<string,number>={};
    for(const mark of source.attendance)if(isPresent(mark.status))counts[mark.date]=(counts[mark.date]??0)+1;
    result.portionsByDate=counts;
  }
  if(read('crmReports')&&source.rnpPlans)result.rnpPlans=source.rnpPlans;
  if(read('staff')){result.staff=source.staff;result.staffTimes=source.staffTimes??[];if(source.kpi)result.kpi=source.kpi;}
  if(read('stock')||read('supplies')){
    // Each warehouse is shown only to those who have its right; movements follow their product.
    result.products=source.products.filter(p=>read(productSection(p)));
    const shown=new Set(result.products.map(p=>p.id));
    result.stock=source.stock.filter(m=>shown.has(m.productId));
  }
  if(read('finance'))result.tuition=source.tuition;
  if(read('expenses'))result.cashTotals=balancesByPaymentMethod(source);
  if(read('finance')||read('expenses')||read('staff')||read('cash')){
    // the cashier sees the children's accounts (to know what is owed), not expenses or salaries
    result.ledger=source.ledger.filter(line=>{const section=ledgerSection(line.type);return section&&(read(section)||(section==='finance'&&read('cash')));});
    result.paymentMethods=paymentMethodList(source);
    // who recorded each line, for the cash desk (older lines: from the change history, which staff do not get)
    const actors=new Map(source.audit.map(a=>[a.id,a.actor]));
    result.ledger=result.ledger.map(line=>line.by||!actors.has(line.id)?line:{...line,by:actors.get(line.id)});
    const names:Record<string,string>={};
    for(const m of source.access?.members??[]){const staff=source.staff.find(x=>x.id===m.staffId);if(staff)names[m.email]=staff.name;}
    result.takerNames=names;
  }
  if(read('reports'))result.summaries=reportSummaries(source);
  // «Маржа»: sums by group and day, no children's names, no single payments or salaries; the last 13 months
  if(read('margin')){const d=new Date();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-12);result.margin=marginFacts(source,d.toISOString().slice(0,8)+'01');}
  if(['attendance','finance','expenses','staff','stock','supplies','health','cash'].some(read))result.closed=source.closed;
  crmScope(source,viewer,result);rosterScope(source,viewer,result);
  if(read('health')){const shown=new Set(result.children.map(c=>c.id));result.health=(source.health??[]).filter(h=>shown.has(h.childId));}
  if(read('iq')){const shown=new Set(result.children.map(c=>c.id));result.iq=(source.iq??[]).filter(h=>shown.has(h.childId));}
  return result;
}
export function demoWithRoles(){
  const state=demo();
  state.access={roles:[
    {id:'demo-educator',name:'Воспитатель',rights:{attendance:'edit',groups:'view',food:'view',crmVisits:'edit'}},
    {id:'demo-accountant',name:'Бухгалтер',rights:{finance:'edit',expenses:'edit',reports:'view'}},
    {id:'demo-sales',name:'Ответственный за приём',rights:{crm:'edit'}},
    {id:'demo-coverage',name:'Менеджер охвата',rights:{...coverageManagerRights}},
  ],members:[{staffId:'s0',email:'educator@example.invalid',roleId:'demo-educator',groupIds:[state.groups[0].id]},{staffId:'s1',email:'admissions@example.invalid',roleId:'demo-sales'}]};
  return addSalesDemo(state);
}
