import type {Row, State} from './model';

export const sections = [
  {id:'crm', title:'Воронка продаж', detail:'Собственные заявки родителей и следующие действия'},
  {id:'crmVisits', title:'Визиты воспитателя', detail:'Назначенные визиты в закреплённых группах'},
  {id:'crmEnroll', title:'Зачисление из заявки', detail:'Оформление ребёнка в группу'},
  {id:'crmReports', title:'Аналитика воронки', detail:'Показатели приёма и выгрузка в Excel'},
  {id:'calls', title:'Аудио-аналитика', detail:'Звонки, записи разговоров, оценки и аналитика'},
  {id:'children', title:'Дети и родители', detail:'Карточки, контакты родителей и условия договора'},
  {id:'groups', title:'Группы', detail:'Состав групп по численности и свободные места'},
  {id:'attendance', title:'Посещаемость', detail:'Журнал за день и месячный табель'},
  {id:'finance', title:'Оплата и начисления', detail:'Лицевые счета детей, платежи и перерасчёты'},
  {id:'cash', title:'Касса', detail:'Приём оплат от родителей и история: кто, когда и сколько принял'},
  {id:'expenses', title:'Расходы и касса', detail:'Расходы сада и остатки по способам оплаты'},
  {id:'staff', title:'Сотрудники', detail:'Карточки сотрудников, оклады и выплаты'},
  {id:'food', title:'Питание', detail:'Меню, порции и ограничения по питанию'},
  {id:'stock', title:'Склад продуктов', detail:'Запасы, поступления и списания'},
  {id:'supplies', title:'Хозяйственный склад', detail:'Хозтовары: запасы, поступления и списания'},
  {id:'health', title:'Медицинский осмотр', detail:'Утренний осмотр детей: температура, кожа, полость рта; журнал для печати'},
  {id:'iq', title:'IQ игры', detail:'Развивающие игры для детей: память, скорость, внимание, логика; IQ-индекс и аналитика'},
  {id:'reports', title:'Отчёты', detail:'Сводные суммы и посещаемость за месяц'},
  {id:'margin', title:'Маржа', detail:'Доход и расходы каждой группы по дням: посещения, питание, зарплата, аренда, коммунальные'},
] as const;
export type Section = typeof sections[number]['id'];
export type Level = 'view'|'add'|'edit';
export type Rights = Partial<Record<Section,Level>>;
// "add" records new entries (attendance marks, arrival/departure times, child cards)
// but never changes existing ones. Corrections stay with the administrator or an editor.
export const addableSections:readonly Section[] = ['attendance','children'];
export const coverageManagerRights:Rights = {attendance:'add',children:'add',groups:'view'};
export type AccessRole = {id:string; name:string; rights:Rights};
export type Membership = {staffId:string; email:string; roleId:string; groupIds?:string[]; userId?:string};
export type AccessBook = {ownerId?:string; roles:AccessRole[]; members:Membership[]};
export type Viewer = {kind:'admin'|'staff'|'none'; name:string; roleName:string; staffId?:string; groupIds?:string[]; rights:Rights};
export type Principal = {id:string; email:string};
export type MonthlySummary = {charged:number; received:number; spent:number; present:number; absent:number};
export const emptyBook = ():AccessBook => ({roles:[],members:[]});
export const noAccess = ():Viewer => ({kind:'none',name:'',roleName:'',rights:{}});
export const administrator = ():Viewer => ({kind:'admin',name:'Владелец сада',roleName:'Администратор',rights:{}});
export const roleViewer = (role:AccessRole, name:string, staffId?:string, groupIds?:string[]):Viewer => ({kind:'staff',name,roleName:role.name,rights:role.rights,staffId,groupIds});
export const normalizeEmail = (email:string) => email.trim().toLowerCase();
export function mayRead(viewer:Viewer, section:string) {
  return viewer.kind==='admin' || (viewer.kind==='staff' && Object.hasOwn(viewer.rights,section) && Boolean(viewer.rights[section as Section]));
}
export function mayWrite(viewer:Viewer, section:string) {
  return viewer.kind==='admin' || (viewer.kind==='staff' && viewer.rights[section as Section]==='edit');
}
export function mayAdd(viewer:Viewer, section:string) {
  return mayWrite(viewer,section) || (viewer.kind==='staff' && addableSections.includes(section as Section) && viewer.rights[section as Section]==='add');
}
export function mayOpen(viewer:Viewer,page:string) {
  if(page==='home') return viewer.kind!=='none';
  if(page==='settings'||page==='roles') return viewer.kind==='admin';
  if(page==='crm')return ['crm','crmVisits','crmEnroll','crmReports'].some(s=>mayRead(viewer,s));
  return mayRead(viewer,page==='tabel'?'attendance':page);
}
export function identify(state:State,person:Principal,ownerEmail:string) {
  const book=state.access??emptyBook(), email=normalizeEmail(person.email);
  if(book.ownerId===person.id || (!book.ownerId && email && email===normalizeEmail(ownerEmail)))
    return {viewer:administrator(),owner:true,needsBinding:!book.ownerId};
  const member=book.members.find(m=>m.userId===person.id) ??
    book.members.find(m=>!m.userId && m.email===email);
  const staff=member && state.staff.find(s=>s.id===member.staffId && s.status==='Работает');
  const role=member && book.roles.find(r=>r.id===member.roleId);
  if(!member||!staff||!role) return {viewer:noAccess(),owner:false,needsBinding:false};
  return {viewer:roleViewer(role,staff.name,member.staffId,member.groupIds),owner:false,needsBinding:!member.userId,member};
}
const entitySections:Record<string,Section>={children:'children',groups:'groups',staff:'staff',menus:'food'};
// Each warehouse has its own right: food products belong to 'stock', household goods to 'supplies'.
export const productSection=(product:Row|undefined):Section=>product?.store==='household'?'supplies':'stock';
export function ledgerSection(type:string):Section | undefined {
  if(['charge','payment','credit','refund'].includes(type)) return 'finance';
  if(type==='expense') return 'expenses';
  if(type==='salary'||type==='salarypay') return 'staff';
}
export function actionAllowed(state:State,viewer:Viewer,action:Row) {
  if(viewer.kind==='admin') return true;
  if(viewer.kind!=='staff') return false;
  const payload=action.payload??{};
  if(action.type.startsWith('crm.')) {
    if(['crm.settings','crm.merge','crm.reopen'].includes(action.type))return false;
    if(action.type==='crm.link')return mayWrite(viewer,'finance');
    if(['crm.prepare','crm.enroll'].includes(action.type))return mayWrite(viewer,'crmEnroll');
    if(action.type==='crm.result')return mayWrite(viewer,'crm')||mayWrite(viewer,'crmVisits');
    return mayWrite(viewer,'crm');
  }
  let section:Section|undefined;
  switch(action.type){
    case 'save':
      // An existing product is judged by the warehouse it already is in, not by what the request claims.
      if(payload.entity==='products') section=productSection(state.products.find(p=>p.id===payload.row?.id)??payload.row);
      else section=Object.hasOwn(entitySections,payload.entity)?entitySections[payload.entity]:undefined;
      if(section==='children'&&!mayWrite(viewer,section))return mayAdd(viewer,section)&&!state.children.some(c=>c.id===payload.row?.id);
      break;
    case 'attendance': case 'arrival': return mayAdd(viewer,'attendance');
    // moving a child to another group: whoever may add children (the manager), without editing the rest of the card
    case 'moveGroup': return mayAdd(viewer,'children');
    // the number of places in a group: the same people; its name, age and teacher stay with those who edit groups
    case 'groupSeats': return mayWrite(viewer,'groups')||mayAdd(viewer,'children');
    // the cashier takes payments without the rest of the finance section
    case 'ledger': if(payload.type==='payment'&&mayWrite(viewer,'cash'))return true; section=ledgerSection(payload.type); break;
    case 'void': section=ledgerSection(state.ledger.find(l=>l.id===payload.id)?.type); break;
    case 'paymentMethod': case 'accrue': case 'monthDiscount': section='finance'; break;
    case 'billing': return false; // only the owner chooses how tuition is counted
    case 'removeChild': return false; // only the owner removes a child's card (a duplicate made by mistake)
    case 'payroll': section='staff'; break;
    case 'health': section='health'; break;
    case 'iq': section='iq'; break;
    case 'staffTime': section='staff'; break;
    case 'kpi': section='staff'; break;
    // the RNP plan: whoever may edit the funnel analytics (the owner always)
    case 'rnpPlan': section='crmReports'; break;
    case 'stock': section=productSection(state.products.find(p=>p.id===payload.productId)); break;
  }
  return Boolean(section && mayWrite(viewer,section));
}
