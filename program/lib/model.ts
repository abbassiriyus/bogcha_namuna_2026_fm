import type { AccessBook, MonthlySummary } from './roles';
import { kpiItem, kpiMax } from './kpi.ts';
import { PLAN_KEYS, RNP_CHANNEL_IDS } from './rnp.ts';
import { addIq, ageLevel, ageOn, foldIq, gameOf, playAge, scoreOf, validLevel, validMetrics, type IqRow } from './iq.ts';
export type Row = Record<string, any>;
export const attendanceStatuses = ['Не отмечен', 'Присутствует', 'Пробный день', 'Болезнь', 'По заявлению', 'Нет причины'] as const;
export type AttendanceStatus = (typeof attendanceStatuses)[number];
export const isPresent = (status: string) => status === 'Присутствует' || status === 'Пробный день';
// monthDiscount: a discount for this month only (the permanent one is child.discount), with its reason.
type TuitionPeriod = {plan: string; rate: number; dailyRates: Record<string, number>; monthDiscount?: number; discountNote?: string};
export type State = {crm?:import("./crm-data").Crm;margin?:import("./margin").MarginFacts;kpi?:Record<string,Record<string,Record<string,number>>>;children:Row[],groups:Row[],staff:Row[],ledger:Row[],attendance:Row[],products:Row[],stock:Row[],menus:Row[],audit:Row[],closed:string[],settings:Row,tuition?:Record<string,TuitionPeriod>,paymentMethods?:string[],access?:AccessBook,groupSizes?:Record<string,number>,portionsByDate?:Record<string,number>,cashTotals?:{name:string;amount:number}[],summaries?:Record<string,MonthlySummary>,health?:Row[],iq?:IqRow[],takerNames?:Record<string,string>,staffTimes?:Row[],/** RNP plans typed by month → channel → key (lib/rnp.ts PLAN_KEYS) */rnpPlans?:Record<string,Record<string,Record<string,number>>>};
export const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const empty=():State=>({children:[],groups:[],staff:[],ledger:[],attendance:[],products:[],stock:[],menus:[],audit:[],closed:[],settings:{name:'NAMUNA BABY',phone:'',address:'',due:10}});
export const balance=(s:State,id:string)=>s.ledger.filter(x=>x.childId===id&&!x.void).reduce((v,x)=>v+(['charge','refund'].includes(x.type)?x.amount:['payment','credit'].includes(x.type)?-x.amount:0),0);
// The price of the latest receipt of a product: a write-off is valued at it unless the user types another one.
export const lastInPrice=(s:State,id:string)=>{for(let i=s.stock.length-1;i>=0;i--){const m=s.stock[i];if(m.productId===id&&m.kind==='in')return Number(m.price)||0;}return 0;};
export const stockBalance=(s:State,id:string)=>Math.round(s.stock.filter(x=>x.productId===id).reduce((v,x)=>v+(x.kind==='in'?x.qty:-x.qty),0)*1e6)/1e6;
const str=(v:any,max=200)=>typeof v==='string'&&v.length<=max;
function requireThat(ok:any,msg:string):asserts ok {if(!ok)throw new Error(msg)}
const pick=(row:Row,keys:string[])=>Object.fromEntries(keys.filter(k=>row[k]!==undefined).map(k=>[k,row[k]]));

// Keep the original ledger values for existing integrations and records.
// Money comes in three streams — cash, bank transfer, card (the user, 18.12: «to'lov 3 ta oqimda keladi naqd, perechisleniye,
// karta … rasxodlar esa naqd puldan bo'ladi»): these are offered and always shown apart; Click is no longer offered, old Click
// lines keep their name. Expenses are always paid in cash.
const standardPaymentMethods = [
 {value:'Наличные', ru:'Наличные', uz:'Naqd pul'},
 {value:'Перевод', ru:'Перечисление (банк)', uz:'Perechisleniye (bank)', also:['Банковский перевод','Bank o‘tkazmasi','Перечисление','Perechisleniye','Bank']},
 {value:'Карта', ru:'Карта / терминал', uz:'Karta / terminal'},
 {value:'Click', ru:'Click', uz:'Click', retired:true},
];
export const paymentStreams = ['Наличные','Перевод','Карта'];
export const expenseMethod = 'Наличные';
/** The three streams first, then any other payment type that was used. */
export const streamColumns = (used:Iterable<string>) => [...paymentStreams, ...[...new Set(used)].filter(k => k && !paymentStreams.includes(k))];
// Payme is no longer offered (the kindergarten takes cash, card, Click and bank transfer); old Payme lines keep their name.
const cleanMethod = (text:string) => text.normalize('NFC').trim().replace(/\s+/gu,' ');
const foldMethod = (text:string) => cleanMethod(text).toLowerCase().replace(/[’‘ʻʼ]/gu,"'");
const standardByLabel = new Map(standardPaymentMethods.flatMap(method =>
 [method.value, method.ru, method.uz, ...((method as {also?:string[]}).also ?? [])].map(label => [foldMethod(label), method] as const)
));
export const paymentMethodKey = (name:string) => standardByLabel.get(foldMethod(name))?.value ?? foldMethod(name);
export function paymentMethodLabel(name:string, language:'ru'|'uz') {
 return standardByLabel.get(foldMethod(name))?.[language] ?? cleanMethod(name);
}
// Two warehouses share the product and movement lists. A product without `store` belongs to the food
// warehouse, so records made before the household warehouse existed stay where they were.
export const stores = ['food','household'] as const;
export type Store = (typeof stores)[number];
export const productStore = (product:Row|undefined):Store => product?.store === 'household' ? 'household' : 'food';
// Product groups ("Моющие средства", ...) are free text. The suggested ones keep their Russian value in
// the records, like the standard payment methods, and are shown in the interface language.
const standardGroups:Record<Store,{ru:string;uz:string}[]> = {
 food: [
  {ru:'Крупы и мука', uz:'Yorma va un'}, {ru:'Молочные продукты', uz:'Sut mahsulotlari'},
  {ru:'Мясо и птица', uz:'Go‘sht va parranda'}, {ru:'Овощи и фрукты', uz:'Sabzavot va mevalar'},
  {ru:'Бакалея', uz:'Baqqollik mollari'}, {ru:'Напитки', uz:'Ichimliklar'},
 ],
 household: [
  {ru:'Моющие средства', uz:'Yuvuvchi vositalar'}, {ru:'Средства гигиены', uz:'Gigiyena vositalari'},
  {ru:'Канцтовары', uz:'Kanselyariya mollari'}, {ru:'Посуда и инвентарь', uz:'Idish-tovoq va jihozlar'},
  {ru:'Постельное бельё', uz:'Choyshab va yotoq jihozlari'}, {ru:'Игрушки', uz:'O‘yinchoqlar'},
 ],
};
const groupByLabel = new Map(stores.flatMap(store => standardGroups[store].flatMap(group =>
 [group.ru, group.uz].map(label => [foldMethod(label), group] as const))));
// Two products with one name ("Ruchka" and "ruchka ") would split the stock in two, so a name is used once across both warehouses.
export const productNameKey = (name:unknown) => typeof name === 'string' ? foldMethod(name) : '';
export function sameNameProduct(s:State, name:unknown, exceptId?:string) {
 const key = productNameKey(name);
 return key ? s.products.find(product => product.id !== exceptId && productNameKey(product.name) === key) : undefined;
}
export const duplicateProductMessage = (other:Row, store:Store) => productStore(other) === store
 ? 'Такое название уже есть на этом складе. Вы вносите товар второй раз — измените существующий.'
 : 'Такое название уже есть на другом складе. Вы вносите товар второй раз.';
export const productGroupKey = (name:string) => foldMethod(groupByLabel.get(foldMethod(name))?.ru ?? name);
export const productGroup = (product:Row) => typeof product.category === 'string' ? cleanMethod(product.category) : '';
export function productGroupLabel(name:string, language:'ru'|'uz') {
 return groupByLabel.get(foldMethod(name))?.[language] ?? cleanMethod(name);
}
// Groups to offer in one warehouse: the suggested ones first, then the nursery's own, in the order they appeared.
export function productGroupList(s:State, store:Store) {
 const names = new Map<string,string>();
 for (const group of standardGroups[store]) names.set(productGroupKey(group.ru),group.ru);
 for (const product of s.products) {
  const name = productGroup(product);
  if (name && productStore(product) === store && !names.has(productGroupKey(name))) names.set(productGroupKey(name),name);
 }
 return Array.from(names.values());
}
function recordProductGroup(s:State, store:Store, raw:unknown) {
 if (raw === undefined || raw === '') return '';
 requireThat(typeof raw==='string' && cleanMethod(raw).length<=60 && !/[\u0000-\u001f\u007f]/u.test(raw),'Укажите название группы длиной до 60 символов');
 const name = cleanMethod(raw);
 if (!name) return '';
 return productGroupList(s,store).find(known=>productGroupKey(known)===productGroupKey(name)) ?? name;
}
const cashSigns = new Map([['payment',1], ['refund',-1], ['expense',-1], ['salarypay',-1]]);
export const usesPaymentMethod = (operation:string) => cashSigns.has(operation);
export function paymentMethodList(s:State) {
 const names = new Map<string,string>();
 function include(raw:unknown) {
  if (typeof raw !== 'string' || !raw.trim()) return;
  const key = paymentMethodKey(raw);
  if (!names.has(key)) names.set(key,cleanMethod(raw));
 }
 standardPaymentMethods.forEach(method=>{if(!(method as {retired?:boolean}).retired)include(method.value)});
 s.paymentMethods?.forEach(include);
 s.ledger.forEach(line=>{if (usesPaymentMethod(line.type)) include(line.method)});
 return Array.from(names.values());
}
export function balancesByPaymentMethod(s:State) {
 const byKey = new Map(paymentMethodList(s).map(name=>[paymentMethodKey(name),{name,amount:0}]));
 for (const line of s.ledger) {
  const sign = cashSigns.get(line.type);
  if (!sign || line.void) continue;
  const key = paymentMethodKey(line.method ?? '');
  // Old cash entries can have an empty method. Keep them in the total.
  const bucket = byKey.get(key) ?? {name:'',amount:0};
  bucket.amount += sign * line.amount;
  byKey.set(key,bucket);
 }
 return Array.from(byKey.values());
}
// Kinds of expenses: the usual ones, then every kind the kindergarten wrote itself (kept in its expense lines,
// a cancelled one too, so a kind added once stays in the list).
export const standardExpenseCategories = ['Продукты','Аренда','Коммунальные услуги','Хозтовары','Ремонт','Реклама','Прочее'];
export const expenseCategoryKey = (name:string) => foldMethod(name);
export function expenseCategoryList(s:State) {
 const names = new Map(standardExpenseCategories.map(n=>[expenseCategoryKey(n),n]));
 for (const line of s.ledger) if (line.type==='expense' && typeof line.category==='string' && line.category.trim() && !names.has(expenseCategoryKey(line.category))) names.set(expenseCategoryKey(line.category),cleanMethod(line.category));
 return [...names.values()];
}
function recordPaymentMethod(s:State, raw:unknown, creatingOnly:boolean) {
 requireThat(typeof raw==='string' && raw.trim(),'Выберите тип оплаты');
 const name = cleanMethod(raw), key = paymentMethodKey(name);
 const existing = paymentMethodList(s).find(method=>paymentMethodKey(method)===key);
 if (existing) {
  requireThat(!creatingOnly,'Такой тип оплаты уже есть в списке');
  return existing;
 }
 requireThat(name.length<=60 && !/[\u0000-\u001f\u007f]/u.test(raw),'Укажите название типа оплаты длиной до 60 символов');
 (s.paymentMethods ??= []).push(name);
 return name;
}

const dailyPlan = 'За день';
const legacyVisits = /^Посещения: (\d+) дн\.$/;
export const isVisitEntry = (entry: Row) => entry.billingPlan === dailyPlan || Boolean(entry.key && legacyVisits.test(entry.note ?? ''));
export const isAttendanceEntry = (entry: Row) => isVisitEntry(entry) || entry.trialAdjustment === true || entry.byDays === true || entry.monthDiscount === true;
// "By days" billing of monthly tariffs (settings.billing === 'days'): a month costs (tariff - discount) / 25 per regular visit,
// and never more than the tariff (25 days or more). What was paid and not used stays on the child's account as an advance
// for the next months, and can be given back with a refund.
export const BILLING_DAYS = 25;
// An employee's day in the staff time sheet.
export const staffDayStatuses = ['Пришёл','Болеет','Отпуск','Отгул','Не пришёл','Выходной'];
// The owner may count a month as another number of days (1-31) in the settings.
export const billingDays = (s: State) => { const n = Number(s.settings?.billingDays); return Number.isInteger(n) && n >= 1 && n <= 31 ? n : BILLING_DAYS; };
export const billsByDays = (s: State) => s.settings?.billing === 'days';
const lastOfMonth = (month: string) => { const [y, m] = month.split('-').map(Number); return month + '-' + String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0'); };
export function netCharges(entries: Row[]) {
 return entries.reduce((sum, line) => sum + (line.void ? 0 : line.type === 'charge' ? line.amount : line.type === 'credit' ? -line.amount : 0), 0);
}
function billableDates(s: State, child: Row, month: string) {
 return [...new Set(s.attendance.filter(a => a.childId === child.id && a.date.startsWith(month) && a.date >= (child.priorStart || child.start) && a.status === 'Присутствует').map(a => String(a.date)))].sort();
}

// Old daily invoices recorded a count but no individual dates. Replay attendance up to that
// invoice when the audit is available, then use existing marks for any missing dates.
function legacyDates(s: State, child: Row, month: string, invoice: Row, count: number) {
 const at = s.audit.findIndex(a => a.type === 'accrue' && invoice.id === a.id + ':' + child.id);
 const dates = new Set<string>();
 if (at >= 0) {
  for (const action of s.audit.slice(at + 1).reverse()) {
   if (action.type !== 'attendance') continue;
   const mark = JSON.parse(action.detail);
   if (!mark.date.startsWith(month) || !mark.children.includes(child.id)) continue;
   if (mark.status === 'Присутствует') dates.add(mark.date);
   else dates.delete(mark.date);
  }
 }
 for (const day of billableDates(s, child, month)) {
  if (dates.size >= count) break;
  dates.add(day);
 }
 return [...dates].sort().slice(0, count);
}

function tuitionPeriod(s: State, child: Row, month: string): TuitionPeriod {
 const key = month + ':' + child.id;
 const saved = s.tuition?.[key];
 if (saved) return saved;
 const invoice = s.ledger.find(line => line.key === key && line.type === 'charge');
 const plan = invoice ? (isVisitEntry(invoice) ? dailyPlan : 'Месячный') : child.plan;
 let rate = child.fee - child.discount;
 const dailyRates: Record<string, number> = {};
 if (invoice && plan === dailyPlan) {
  const count = Number(legacyVisits.exec(invoice.note)?.[1]);
  if (count > 0 && Number.isSafeInteger(invoice.amount / count)) {
   const billedRate = invoice.amount / count;
   for (const day of legacyDates(s, child, month, invoice, count)) dailyRates[day] = invoice.void ? 0 : billedRate;
   if (child.plan !== dailyPlan) rate = billedRate;
  }
 } else if (invoice) rate = invoice.amount;
 return {plan, rate, dailyRates};
}

export function visitTerms(s: State, child: Row, day: string) {
 const key = day.slice(0, 7) + ':' + child.id;
 const period = s.tuition?.[key];
 if (period) {
  const rate = period.plan === child.plan && period.plan === dailyPlan ? child.fee - child.discount : period.rate;
  return {plan: period.plan, rate: period.dailyRates[day] ?? rate};
 }
 const invoice = s.ledger.find(line => line.key === key && line.type === 'charge');
 if (!invoice) return {plan: child.plan, rate: child.fee - child.discount};
 if (!isVisitEntry(invoice)) return {plan: 'Месячный', rate: invoice.amount};
 const days = Number(legacyVisits.exec(invoice.note)?.[1]);
 return {plan: dailyPlan, rate: days > 0 ? invoice.amount / days : child.fee - child.discount};
}

// The card's price (fee − discount) counts from the start: every open month billed by days is recalculated with it, whole
// (the user, 25.12: «tizim boshidan ham … hozir kiritgan summamiz bo'yicha hisoblasin» — discounts corrected on 22.12 had
// left December (and an open November) on the old price; a child made free was still billed by the old price).
// Closed months and months billed per day stay as they were.
function repriceOpenMonths(s: State, child: Row, id: string, date: string) {
 if (!billsByDays(s) || child.plan === dailyPlan) return;
 const rate = child.fee - child.discount;
 for (const [key, period] of Object.entries(s.tuition ?? {})) {
  if (!key.endsWith(':' + child.id)) continue;
  const month = key.slice(0, 7);
  if (s.closed.includes(month) || month > date.slice(0, 7) || period.plan === dailyPlan || period.rate === rate) continue;
  const last = lastOfMonth(month);
  reconcileTuition(s, child, month, {...period, rate}, id + ':' + month, last < date ? last : date, false, 'Перерасчёт: изменена плата за сад или скидка');
 }
}

function reconcileTuition(s: State, child: Row, month: string, period: TuitionPeriod, id: string, postingDate: string, issueMonthly: boolean, note?: string) {
 reconcileCharges(s, child, month, period, id, postingDate, issueMonthly, note);
 if (period.plan === dailyPlan || !billsByDays(s)) syncMonthDiscount(s, child, month, period, id, postingDate, note);
}

// A fixed month or a day tariff: the one-month discount is its own credit line, never more than the month's charges.
// (Billing by days takes it into the daily price instead, so it shrinks with the days not come.)
function syncMonthDiscount(s: State, child: Row, month: string, period: TuitionPeriod, id: string, postingDate: string, note?: string) {
 const key = month + ':' + child.id;
 const lines = s.ledger.filter(line => line.key === key);
 const given = lines.filter(line => line.monthDiscount), charged = netCharges(lines.filter(line => !line.monthDiscount));
 const want = Math.max(0, Math.min(period.monthDiscount || 0, charged));
 const change = want + netCharges(given);
 if (!change) return;
 s.ledger.push({
  id: id + ':' + child.id + ':discount', key, billingPlan: period.plan, monthDiscount: true, childId: child.id,
  type: change > 0 ? 'credit' : 'charge', date: postingDate, amount: Math.abs(change),
  note: change > 0 ? note ?? ('Скидка на месяц' + (period.discountNote ? ': ' + period.discountNote : '')) : note ?? 'Скидка на месяц уменьшена',
  method: '', category: 'Обучение', void: false
 });
}

function reconcileCharges(s: State, child: Row, month: string, period: TuitionPeriod, id: string, postingDate: string, issueMonthly: boolean, noteOverride?: string) {
 const key = month + ':' + child.id;
 const days = billableDates(s, child, month);
 const daily = period.plan === dailyPlan;
 const all = s.ledger.filter(line => line.key === key);
 const lines = !daily && billsByDays(s) ? all : all.filter(line => !line.monthDiscount);
 if (!daily && billsByDays(s)) {
  // A voided invoice stays as the user left it.
  if (lines.some(line => line.type === 'charge' && !line.byDays && !line.trialAdjustment && !line.monthDiscount && line.void)) return;
  if (!lines.length && !days.length) return;
  const per = billingDays(s);
  const target = Math.round(Math.min(days.length, per) * Math.max(0, period.rate - (period.monthDiscount || 0)) / per);
  const change = target - netCharges(lines);
  (s.tuition ??= {})[key] = period;
  if (!change) return;
  s.ledger.push({
   id: id + ':' + child.id, key, billingPlan: period.plan, byDays: true, childId: child.id,
   type: change > 0 ? 'charge' : 'credit', date: postingDate, amount: Math.abs(change),
   note: noteOverride ?? (change > 0 ? 'Начисление по посещениям' : 'Перерасчёт по посещениям'), method: '', category: 'Обучение', void: false
  });
  return;
 }
 let delta: number;
 let trialAdjustment = false;
 if (daily) {
  if (!lines.length && !days.length) return;
  if (child.plan === dailyPlan) period.rate = child.fee - child.discount;
  let target = 0;
  for (const day of days) {
   period.dailyRates[day] ??= period.rate;
   target += period.dailyRates[day];
  }
  delta = target - netCharges(lines);
 } else {
  const hasOnlyTrialVisits = !days.length && s.attendance.some(mark =>
   mark.childId === child.id && mark.date.startsWith(month + '-') && mark.status === 'Пробный день');
  const invoice = lines.find(line => line.type === 'charge' && !line.trialAdjustment);
  if (invoice?.void) return;
  if (!invoice) {
   if (hasOnlyTrialVisits || (!days.length && !issueMonthly)) return;
   delta = period.rate;
  } else {
   // A fixed invoice is waived for a trial-only month. Reinstate its original
   // amount once regular billing resumes, leaving ordinary absences unchanged.
   if (!hasOnlyTrialVisits && (!lines.some(line => line.trialAdjustment) || (!days.length && !issueMonthly))) return;
   const target = hasOnlyTrialVisits ? 0 : invoice.amount;
   delta = target - netCharges(lines);
   trialAdjustment = true;
  }
 }
 (s.tuition ??= {})[key] = period;
 if (!delta) return;
 const note = daily ? (delta > 0 ? 'Начисление по посещаемости' : 'Уменьшение по посещаемости')
  : trialAdjustment ? (delta < 0 ? 'Перерасчёт за пробные дни' : 'Восстановление месячной платы') : 'Плата за месяц';
 s.ledger.push({
  id: id + ':' + child.id, key, billingPlan: period.plan, childId: child.id,
  type: delta > 0 ? 'charge' : 'credit', date: postingDate, amount: Math.abs(delta),
  note, ...(trialAdjustment ? {trialAdjustment: true} : {}), method: '', category: 'Обучение', void: false
 });
}

/**
 * Why a child's card may not be removed (empty: it may). The owner removes a card made by mistake — a duplicate (24.12: the
 * owner could not remove a second «Jabbarov MuhammadMurod»). Money taken stays: a card with payments or refunds that are not
 * cancelled is refused, so the cash desk's totals never change by a removal; a closed month is never touched.
 */
export function childRemovalBlock(s:State, id:string, uz=false):string {
 const money=s.ledger.filter(x=>x.childId===id&&!x.void&&['payment','refund'].includes(x.type));
 const sum=new Intl.NumberFormat('ru-RU').format(money.reduce((v,x)=>v+x.amount,0));
 if(money.length)return uz?`Bolada to‘lov yoki qaytarishlar bor (${money.length} ta, ${sum} so‘m). Avval ularni «Kassa»da yoki shaxsiy hisobda o‘chiring — keyin kartani o‘chirish mumkin.`:`У ребёнка есть оплаты или возвраты (${money.length} на ${sum} сум). Сначала удалите их в «Касса» или в лицевом счёте — после этого карточку можно удалить.`;
 const months=[...s.ledger.filter(x=>x.childId===id).map(x=>x.date),...s.attendance.filter(x=>x.childId===id).map(x=>x.date)].map(d=>String(d).slice(0,7));
 const closed=months.find(m=>s.closed.includes(m));
 if(closed)return uz?`Bolaning yopilgan oyda (${closed}) yozuvlari bor. Kartani o‘chirish uchun oyni sozlamalarda oching.`:`У ребёнка есть записи в закрытом месяце ${closed}. Откройте месяц в настройках, чтобы удалить карточку.`;
 return '';
}

export function reduce(input:State, action:Row, actor:string):State {
 const s=structuredClone(input),{type,payload:p={}}=action; const date=today();
 const id=action.id;requireThat(str(id,100)&&id.length>5,'Некорректный идентификатор');
 if(s.audit.some(x=>x.id===id))return s;
 const validDate=(v:any)=>str(v,10)&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v));
 const open=(d:string)=>requireThat(!s.closed.includes(d.slice(0,7)),'Месяц закрыт. Откройте его в настройках.');
 const amount=(n:any)=>requireThat(Number.isSafeInteger(n)&&n>0&&n<=1e12,'Укажите положительную целую сумму');
 if(type==='save'){
  requireThat(['children','groups','staff','products','menus'].includes(p.entity),'Неизвестный раздел');
  const rows=s[p.entity as keyof State] as Row[]; const r={...p.row};
  requireThat(str(r.id,100)&&str(r.name)&&r.name.trim(),'Укажите название или ФИО');
  for(const v of Object.values(r))requireThat(typeof v==='number'?Number.isFinite(v):typeof v==='string'&&v.length<=3000,'Некорректное поле');
  if(p.entity==='children'){
   requireThat(validDate(r.birth)&&r.birth<=date&&validDate(r.start),'Проверьте даты');
   requireThat(['Посещает','Ожидание','Выбыл'].includes(r.status),'Некорректный статус');
   requireThat(Number.isSafeInteger(r.fee)&&r.fee>=0&&r.fee<=1e10,'Проверьте плату за сад');
   requireThat(Number.isSafeInteger(r.discount)&&r.discount>=0&&r.discount<=r.fee,'Скидка не может превышать плату за сад');
   requireThat(['Месячный','За день'].includes(r.plan),'Проверьте тип платы за сад');
   requireThat(s.groups.some(g=>g.id===r.groupId),'Выберите группу');
   const g=s.groups.find(g=>g.id===r.groupId)!;
   requireThat(r.status!=='Посещает'||s.children.filter(c=>c.id!==r.id&&c.groupId===g.id&&c.status==='Посещает').length<g.capacity,'В группе нет свободных мест');
  }
  if(p.entity==='groups')requireThat(Number.isInteger(r.capacity)&&r.capacity>0&&r.capacity>=s.children.filter(c=>c.groupId===r.id&&c.status==='Посещает').length,'Вместимость меньше числа детей или не указана');
  if(p.entity==='staff'){requireThat(Number.isSafeInteger(r.salary)&&r.salary>=0,'Проверьте оклад');requireThat(!r.groupId||s.groups.some(g=>g.id===r.groupId),'Выберите группу');if(!r.groupId)delete r.groupId;requireThat(r.birth===undefined||r.birth===''||(validDate(r.birth)&&r.birth<=date),'Проверьте дату рождения');}
  if(p.entity==='products'){
   requireThat(Number.isFinite(r.minimum)&&r.minimum>=0,'Проверьте минимальный остаток');
   // The warehouse is chosen once, when the product is created; its movements stay with it.
   const existing=rows.find(x=>x.id===r.id);
   // Records made before this check may already hold a pair; such a product can still be saved under its own name.
   if(!existing||productNameKey(existing.name)!==productNameKey(r.name)){
    const other=sameNameProduct(s,r.name,r.id);
    requireThat(!other,other?duplicateProductMessage(other,existing?productStore(existing):productStore(r)):'');
   }
   requireThat(r.store===undefined||stores.includes(r.store),'Выберите склад');
   const store=existing?productStore(existing):productStore(r);
   if(store==='household')r.store=store; else delete r.store;
   const group=recordProductGroup(s,store,r.category);
   if(group)r.category=group; else delete r.category;
   // a pack (lib/units.ts): how much of the product's unit is in one, e.g. 0.3 кг of butter; empty or 0 — sold loose
   if(r.pack===undefined||r.pack===''||r.pack===null||r.pack===0){delete r.pack;delete r.packName;}
   else{
    requireThat(Number.isFinite(r.pack)&&r.pack>0&&r.pack<=100000,'Проверьте размер упаковки');
    r.pack=Math.round(r.pack*1e6)/1e6;
    if(typeof r.packName==='string'&&r.packName.trim()){requireThat(r.packName.trim().length<=20,'Название упаковки — до 20 символов');r.packName=cleanMethod(r.packName);}else delete r.packName;
   }
  }
  const i=rows.findIndex(x=>x.id===r.id);if(i<0)rows.push(r);else rows[i]=r;
  if(p.entity==='children')repriceOpenMonths(s,r,id,date);
 }else if(type==='attendance'){
  requireThat(validDate(p.date)&&p.date<=date,'Нельзя отмечать будущие даты');open(p.date);
  requireThat(Array.isArray(p.children)&&p.children.every((i:string)=>s.children.some(c=>c.id===i)),'Ребёнок не найден');
  requireThat(attendanceStatuses.includes(p.status),'Неверный статус');
  const month = p.date.slice(0,7);
  for (const childId of new Set<string>(p.children)) {
   const child = s.children.find(c => c.id === childId)!;
   if (p.keepTrialDays && p.status === 'Присутствует' && s.attendance.some(mark =>
    mark.childId === childId && mark.date === p.date && mark.status === 'Пробный день')) continue;
   requireThat(p.status !== 'Присутствует' || p.date >= child.start, 'Дата посещения раньше даты поступления');
   const period = tuitionPeriod(s, child, month);
   const prior = s.attendance.find(a => a.date === p.date && a.childId === childId);
   s.attendance = s.attendance.filter(a => a.date !== p.date || a.childId !== childId);
   // Arrival and departure times belong to a visit, so they survive only while the child stays present.
   const times = p.status === 'Присутствует' && prior?.status === 'Присутствует' ? pick(prior, ['arrived','left']) : {};
   if (p.status !== 'Не отмечен') s.attendance.push({childId, date:p.date, status:p.status, ...times});
   reconcileTuition(s, child, month, period, id, p.date, false);
  }
 }else if(type==='arrival'){
  requireThat(validDate(p.date)&&p.date<=date,'Нельзя отмечать будущие даты');open(p.date);
  requireThat(p.kind==='arrived'||p.kind==='left','Неверная операция');
  requireThat(p.time===''||(str(p.time,5)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)),'Проверьте время');
  const child=s.children.find(c=>c.id===p.childId);
  requireThat(child,'Ребёнок не найден');
  let mark=s.attendance.find(a=>a.childId===child.id&&a.date===p.date);
  if(p.kind==='arrived'&&p.time){
   requireThat(!mark||mark.status==='Присутствует','Сначала исправьте отметку за день');
   requireThat(p.date>=child.start,'Дата посещения раньше даты поступления');
   requireThat(!mark?.left||mark.left>=p.time,'Время прихода позже времени ухода');
   if(!mark){
    const month=p.date.slice(0,7),period=tuitionPeriod(s,child,month);
    mark={childId:child.id,date:p.date,status:'Присутствует'};s.attendance.push(mark);
    reconcileTuition(s,child,month,period,id,p.date,false);
   }
  }else{
   requireThat(mark?.status==='Присутствует','Сначала отметьте приход ребёнка');
   if(p.kind==='left'&&p.time)requireThat(!mark.arrived||mark.arrived<=p.time,'Время ухода раньше времени прихода');
   if(p.kind==='arrived'&&!p.time)requireThat(!mark.left,'Сначала удалите время ухода');
  }
  if(p.time)mark![p.kind]=p.time;else delete mark![p.kind];
 }else if(type==='billing'){
  requireThat(p.mode==='days'||p.mode==='month','Неверный способ расчёта');
  requireThat(p.days===undefined||(Number.isInteger(p.days)&&p.days>=1&&p.days<=31),'Число дней в месяце: от 1 до 31');
  s.settings={...s.settings,billing:p.mode,...(p.days!==undefined?{billingDays:p.days}:{})};
  // Switching to days recalculates every open month of the monthly tariffs; closed months stay as they are.
  // Switching back changes only what is billed from now on.
  if(p.mode==='days')for(const child of s.children){
   const months=new Set<string>([
    ...s.attendance.filter(a=>a.childId===child.id).map(a=>String(a.date).slice(0,7)),
    ...s.ledger.filter(l=>l.childId===child.id&&typeof l.key==='string'&&/^\d{4}-\d{2}:/.test(l.key)).map(l=>l.key.slice(0,7)),
   ]);
   for(const month of [...months].sort()){
    if(s.closed.includes(month)||month>date.slice(0,7))continue;
    const period=tuitionPeriod(s,child,month);
    if(period.plan===dailyPlan)continue;
    const last=lastOfMonth(month);
    reconcileTuition(s,child,month,period,id+':'+month,last<date?last:date,false);
   }
  }
 }else if(type==='paymentMethod'){
  recordPaymentMethod(s,p.name,true);
 }else if(type==='ledger'){
  requireThat(['charge','payment','credit','refund','expense','salary','salarypay'].includes(p.type),'Неверная операция');amount(p.amount);
  // one payment in several ways (cash + card …): its parts become lines of their own, the first keeps the action id
  const parts:Row[]|undefined=p.parts===undefined?undefined:p.parts;
  if(parts!==undefined){
   requireThat(p.type==='payment'&&Array.isArray(parts)&&parts.length>=1&&parts.length<=4,'Проверьте части оплаты');
   for(const part of parts){amount(part?.amount);requireThat(str(part.method,60)&&part.method.trim(),'Выберите тип оплаты');}
   requireThat(parts.reduce((a,x)=>a+x.amount,0)===p.amount,'Сумма частей не равна сумме оплаты');
  }requireThat(validDate(p.date),'Проверьте дату');open(p.date);
  if(p.type==='expense'&&p.parts===undefined)p.method=expenseMethod;
  requireThat(str(p.note,1000)&&str(p.category)&&str(p.method),'Проверьте поля');
  if(['charge','payment','credit','refund'].includes(p.type))requireThat(s.children.some(c=>c.id===p.childId),'Выберите ребёнка');
  if(['salary','salarypay'].includes(p.type))requireThat(s.staff.some(c=>c.id===p.staffId),'Выберите сотрудника');
  requireThat(!['credit','refund'].includes(p.type)||p.note.trim(),'Укажите основание');
  if(p.type==='expense'){requireThat(p.category.trim().length<=60&&!/[\u0000-\u001f\u007f]/u.test(p.category),'Укажите вид расхода длиной до 60 символов');p.category=expenseCategoryList(s).find(n=>expenseCategoryKey(n)===expenseCategoryKey(p.category))??(cleanMethod(p.category)||'Прочее');}
  const {type: operation, childId, staffId, amount: sum, date: posted, note, category} = p;
  if(parts){
   parts.forEach((part,i)=>s.ledger.push({id:i?id+':'+i:id, type: operation, childId, amount: part.amount, date: posted, note, category, method: recordPaymentMethod(s,part.method,false), void:false, by: actor, ...(parts.length>1?{split:id}:{})}));
  }else{
  const method = usesPaymentMethod(operation) ? recordPaymentMethod(s,p.method,false) : p.method;
  // by: who recorded it (the cash desk shows who took each payment)
  s.ledger.push({id, type: operation, childId, staffId, amount: sum, date: posted, note, category, method, void:false, by: actor});
  }
 }else if(type==='accrue'){
  requireThat(/^\d{4}-\d{2}$/.test(p.month),'Проверьте месяц');open(p.month);
  for (const child of s.children) {
   const issueMonthly = child.status === 'Посещает' && child.start.slice(0,7) <= p.month;
   const period = tuitionPeriod(s, child, p.month);
   reconcileTuition(s, child, p.month, period, id, p.month + '-01', issueMonthly);
  }
 }else if(type==='moveGroup'){
  // children go to another group; their attendance, account and tariff stay as they are
  requireThat(Array.isArray(p.childIds)&&p.childIds.length>0&&p.childIds.length<=500,'Выберите детей');
  const g=s.groups.find(x=>x.id===p.groupId);requireThat(Boolean(g),'Выберите группу');
  const moving=[...new Set(p.childIds as string[])].map(id=>s.children.find(c=>c.id===id));
  requireThat(moving.every(Boolean),'Ребёнок не найден');
  const coming=(moving as Row[]).filter(c=>c.groupId!==g!.id);
  requireThat(coming.length>0,'Дети уже в этой группе');
  const seats=s.children.filter(c=>c.groupId===g!.id&&c.status==='Посещает').length+coming.filter(c=>c.status==='Посещает').length;
  requireThat(seats<=g!.capacity,'В группе нет свободных мест');
  for(const c of coming)c.groupId=g!.id;
 }else if(type==='groupSeats'){
  // how many children a group takes; never fewer than already attend it
  const g=s.groups.find(x=>x.id===p.groupId);requireThat(Boolean(g),'Выберите группу');
  requireThat(Number.isInteger(p.capacity)&&p.capacity>0&&p.capacity<=500,'Укажите количество мест от 1 до 500');
  requireThat(p.capacity>=s.children.filter(c=>c.groupId===g!.id&&c.status==='Посещает').length,'Мест не может быть меньше, чем детей в группе');
  g!.capacity=p.capacity;
 }else if(type==='staffTime'){
  // an employee's day: when they came and left, or why not (ill, on leave, day off); everything empty removes the day
  requireThat(validDate(p.date)&&p.date<=date,'Нельзя отмечать будущие даты');open(p.date);
  requireThat(s.staff.some(x=>x.id===p.staffId),'Выберите сотрудника');
  const time=(v:unknown)=>{const t=v===undefined||v===null?'':String(v);requireThat(t===''||/^([01]\d|2[0-3]):[0-5]\d$/.test(t),'Проверьте время');return t;};
  const came=time(p.in),left=time(p.out),note=String(p.note??'').trim();
  requireThat(p.status===undefined||p.status===''||staffDayStatuses.includes(p.status),'Неверный статус');
  requireThat(note.length<=200,'Слишком длинный комментарий');
  requireThat(!came||!left||left>=came,'Время ухода раньше времени прихода');
  const status=came||left?'Пришёл':String(p.status||'');
  requireThat(!left||came||status==='Пришёл','Сначала укажите время прихода');
  s.staffTimes??=[];
  const i=s.staffTimes.findIndex(x=>x.date===p.date&&x.staffId===p.staffId);
  if(!status&&!note){if(i>=0)s.staffTimes.splice(i,1);}
  else{const row:Row={id:p.date+':'+p.staffId,date:p.date,staffId:p.staffId,status:status||'Пришёл',...(came?{in:came}:{}),...(left?{out:left}:{}),...(note?{note}:{}),by:actor};if(i>=0)s.staffTimes[i]=row;else s.staffTimes.push(row);}
 }else if(type==='kpi'){
  // a KPI figure the head typed for one employee and month (lib/kpi.ts); an empty one is removed and the counted figure is used again
  requireThat(typeof p.month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month)&&p.month<=date.slice(0,7),'Проверьте месяц');open(p.month+'-01');
  const x=s.staff.find(r=>r.id===p.staffId);requireThat(Boolean(x),'Выберите сотрудника');
  const item=kpiItem(x,String(p.key));requireThat(Boolean(item),'Показатель не найден');
  s.kpi??={};const m=(s.kpi[p.month]??={}),one=(m[p.staffId]??={});
  if(p.value===null||p.value===undefined||p.value==='')delete one[item!.key];
  else{const v=Number(String(p.value).replace(',','.'));requireThat(Number.isFinite(v)&&v>=0&&v<=kpiMax(item!),'Проверьте значение: от 0 до '+kpiMax(item!));one[item!.key]=Math.round(v*100)/100;}
  if(!Object.keys(one).length)delete m[p.staffId];if(!Object.keys(m).length)delete s.kpi[p.month];
 }else if(type==='health'){
  // the nurse's morning check of one day: temperature, skin, mouth; an empty row removes the record
  requireThat(validDate(p.date)&&p.date<=date,'Нельзя заполнять будущие даты');open(p.date);
  requireThat(Array.isArray(p.rows)&&p.rows.length>0&&p.rows.length<=500,'Нет записей для сохранения');
  s.health??=[];
  for(const r of p.rows){
   requireThat(r&&s.children.some(c=>c.id===r.childId),'Ребёнок не найден');
   const temp=r.temp===null||r.temp===undefined||r.temp===''?undefined:Number(r.temp);
   requireThat(temp===undefined||(Number.isFinite(temp)&&temp>=34&&temp<=42.5),'Температура: от 34 до 42,5');
   const skin=String(r.skin??'').trim(),mouth=String(r.mouth??'').trim();
   requireThat(skin.length<=60&&mouth.length<=60,'Слишком длинная запись');
   const i=s.health.findIndex(h=>h.date===p.date&&h.childId===r.childId);
   if(temp===undefined&&!skin&&!mouth){if(i>=0)s.health.splice(i,1);continue;}
   const row:Row={id:p.date+':'+r.childId,date:p.date,childId:r.childId,...(temp!==undefined?{temp:Math.round(temp*10)/10}:{}),...(skin?{skin}:{}),...(mouth?{mouth}:{}),by:actor};
   if(i>=0)s.health[i]=row;else s.health.push(row);
  }
 }else if(type==='iq'){
  // finished children's games (lib/iq.ts): the points are counted here from the raw figures, for the child's age that day
  const c=s.children.find(x=>x.id===p.childId);requireThat(c,'Ребёнок не найден');
  requireThat(validDate(p.date)&&p.date<=date,'Проверьте дату');
  requireThat(Array.isArray(p.results)&&p.results.length>0&&p.results.length<=20,'Нет результатов для сохранения');
  // a card without a birth date: the age the teacher chose for the game
  const age=playAge(ageOn(c.birth,p.date)||Number(p.age)||5);
  s.iq??=[];
  for(const r of p.results){
   requireThat(r&&gameOf(r.game)&&validMetrics(r)&&(r.lv===undefined||validLevel(r.lv)),'Проверьте результат игры');
   const lv=r.lv??ageLevel(age); // the level played; without one, that of the age
   addIq(s.iq,{childId:c.id,date:p.date,age,by:actor},r.game,scoreOf(r.game,age,r,lv),r.ms,lv);
  }
  s.iq=foldIq(s.iq,date);
 }else if(type==='monthDiscount'){
  const child=s.children.find(c=>c.id===p.childId);requireThat(child,'Ребёнок не найден');
  requireThat(typeof p.month==='string'&&/^\d{4}-\d{2}$/.test(p.month),'Проверьте месяц');open(p.month+'-01');
  requireThat(Number.isSafeInteger(p.amount)&&p.amount>=0&&p.amount<=1e10,'Укажите сумму скидки');
  requireThat(str(p.note,1000)&&p.note.trim(),'Укажите основание');
  const period=tuitionPeriod(s,child!,p.month);
  requireThat(period.plan===dailyPlan||p.amount<=period.rate,'Скидка не может превышать плату за месяц');
  if(p.amount)period.monthDiscount=p.amount;else delete period.monthDiscount;
  period.discountNote=p.note.trim();
  (s.tuition??={})[p.month+':'+child!.id]=period;
  const posted=date.startsWith(p.month)?date:date<p.month?p.month+'-01':lastOfMonth(p.month);
  reconcileTuition(s,child!,p.month,period,id,posted,false,p.amount?'Скидка на месяц: '+p.note.trim():'Скидка на месяц снята: '+p.note.trim());
 }else if(type==='payroll'){
  requireThat(/^\d{4}-\d{2}$/.test(p.month),'Проверьте месяц');open(p.month);
  for(const c of s.staff.filter(x=>x.status==='Работает'&&x.salary>0)){const key=`salary:${p.month}:${c.id}`;if(!s.ledger.some(x=>x.key===key))s.ledger.push({id:`${id}:${c.id}`,key,staffId:c.id,type:'salary',date:p.month+'-01',amount:c.salary,note:'Оклад за месяц',method:'',category:'Зарплата',void:false});}
 }else if(type==='void'){
  const r=s.ledger.find(x=>x.id===p.id);
  requireThat(r&&!r.void,'Операция не найдена');open(r.date);
  requireThat(!r.monthDiscount,'Скидку на месяц меняйте в карточке ребёнка: укажите 0, чтобы её убрать');
  requireThat(!isAttendanceEntry(r),'Исправьте отметку в посещаемости или внесите ручной перерасчёт');
  requireThat(str(p.reason,1000)&&p.reason.trim(),'Укажите причину отмены');
  r.void=true;r.reason=p.reason;
  // a payment paid in parts is cancelled whole
  if(r.split)for(const line of s.ledger.filter(x=>x.split===r.split&&!x.void)){line.void=true;line.reason=p.reason;}
  if (r.key && r.type === 'charge') {
   for (const line of s.ledger.filter(x=>x.key === r.key && x.trialAdjustment && !x.void)) {
    line.void = true;
    line.reason = p.reason;
   }
  }
 }else if(type==='removeChild'){
  // the card and everything that belongs only to it: charges and recalculations, cancelled payments, marks, the month's terms,
  // the nurse's checks; a request of the CRM keeps its history and only loses the link. The journal keeps all of it.
  const c=s.children.find(x=>x.id===p.childId);requireThat(c,'Ребёнок не найден');
  const why=childRemovalBlock(s,c.id);requireThat(!why,why);
  const tuition=Object.entries(s.tuition??{}).filter(([k])=>k.endsWith(':'+c.id));
  p.name=c.name;
  p.removed={child:c,ledger:s.ledger.filter(x=>x.childId===c.id),attendance:s.attendance.filter(x=>x.childId===c.id),tuition:Object.fromEntries(tuition),health:(s.health??[]).filter(h=>h.childId===c.id),iq:(s.iq??[]).filter(h=>h.childId===c.id)};
  s.children=s.children.filter(x=>x.id!==c.id);s.ledger=s.ledger.filter(x=>x.childId!==c.id);s.attendance=s.attendance.filter(x=>x.childId!==c.id);
  for(const [k] of tuition)delete s.tuition![k];
  if(s.health)s.health=s.health.filter(h=>h.childId!==c.id);
  if(s.iq)s.iq=s.iq.filter(h=>h.childId!==c.id);
  for(const l of s.crm?.leads??[])if(l.childId===c.id)delete l.childId;
 }else if(type==='stock'){
  requireThat(s.products.some(x=>x.id===p.productId),'Выберите продукт');requireThat(Number.isFinite(p.qty)&&p.qty>0,'Укажите количество');requireThat(['in','out'].includes(p.kind),'Неверная операция');requireThat(validDate(p.date),'Проверьте дату');open(p.date);
  requireThat(Number.isFinite(p.price)&&p.price>=0&&str(p.note,1000),'Проверьте цену');if(p.kind==='out')requireThat(stockBalance(s,p.productId)>=p.qty-1e-9,'Недостаточный остаток');
  // typed in packs or grams (lib/units.ts movementOf): the money of the line is kept as typed, and must agree with qty × price
  if(p.sum!==undefined)requireThat(Number.isSafeInteger(p.sum)&&p.sum>=0&&p.sum<=1e12&&Math.abs(p.qty*p.price-p.sum)<=1+p.sum*1e-6,'Проверьте сумму');
  if(p.entered!==undefined){const e=p.entered;requireThat(e&&typeof e==='object'&&Number.isFinite(e.qty)&&e.qty>0&&['pack','small'].includes(e.key)&&Number.isFinite(e.factor)&&e.factor>0&&Math.abs(e.qty*e.factor-p.qty)<=1e-6*Math.max(1,p.qty),'Проверьте количество');p.entered={qty:e.qty,key:e.key,factor:e.factor};}
  s.stock.push({...p,id});
 }else if(type==='close'){
  requireThat(/^\d{4}-\d{2}$/.test(p.month),'Проверьте месяц');s.closed=s.closed.includes(p.month)?s.closed.filter(m=>m!==p.month):[...s.closed,p.month];
 }else if(type==='rnpPlan'){
  // a plan figure of one RNP channel and month (lib/rnp.ts): budget, leads, shares of the funnel, check; empty = back to the default
  requireThat(typeof p.month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month),'Проверьте месяц');
  requireThat(RNP_CHANNEL_IDS.includes(p.block),'Канал не найден');
  const spec=PLAN_KEYS.find(k=>k.key===p.key);requireThat(Boolean(spec),'Показатель не найден');
  s.rnpPlans??={};const m=(s.rnpPlans[p.month]??={}),one=(m[p.block]??={});
  if(p.value===null||p.value===undefined||p.value==='')delete one[spec!.key];
  else{const v=Number(String(p.value).replace(/\s/g,'').replace(',','.'));requireThat(Number.isFinite(v)&&v>=0&&v<=spec!.max,'Проверьте значение: от 0 до '+spec!.max);one[spec!.key]=Math.round(v*100)/100;}
  if(!Object.keys(one).length)delete m[p.block];if(!Object.keys(m).length)delete s.rnpPlans[p.month];
 }else if(type==='settings'){
  requireThat(str(p.name)&&p.name.trim()&&str(p.phone)&&str(p.address,500),'Проверьте настройки');const {billing:_ignored,billingDays:_days,...fields}=p;s.settings={...s.settings,...fields};
 }else throw new Error('Неизвестное действие');
 s.audit.unshift({id,date:new Date().toISOString(),actor,type,detail:JSON.stringify(p)});return s;
}
export function demo():State{
 const s=empty(),d=today(),m=d.slice(0,7);
 s.groups=[{id:'g1',name:'Солнышки',age:'3–4 года',capacity:12,teacher:'Дилноза Каримова',color:'orange'},{id:'g2',name:'Звёздочки',age:'4–5 лет',capacity:14,teacher:'Малика Юсупова',color:'purple'},{id:'g3',name:'Почемучки',age:'5–6 лет',capacity:14,teacher:'Нигина Алиева',color:'green'}];
 const names=['Амина Каримова','Мухаммад Алиев','Сафия Рахимова','Имрон Юсупов','Мадина Ахмедова','Азиз Исмоилов','Ясмина Саидова','Умар Набиев','Марьям Турсунова','Али Хасанов','Самира Абдуллаева','Амир Мирзаев'];
 s.children=names.map((name,i)=>({id:'c'+i,name,birth:`202${i%3}-05-12`,start:m+'-01',groupId:'g'+(i%3+1),parent:['Нодира','Фаррух','Шахноза'][i%3]+' (пример)',phone:'+998 90 000 00 '+String(i).padStart(2,'0'),allowed:'Мама, папа',allergy:i===2?'Без молочных продуктов':'',status:'Посещает',plan:'Месячный',fee:2500000,discount:i===3?250000:0,note:'Демонстрационная карточка'}));
 for (const index of [0, 2]) Object.assign(s.children[index], {plan:dailyPlan, fee:100000});
 // A sample school week for the monthly plans. The daily examples retain one-day balances.
 for (let n = Math.max(1, Number(d.slice(8)) - 10); n < Number(d.slice(8)); n++) {
  const day = m + '-' + String(n).padStart(2,'0'), weekday = new Date(day + 'T12:00:00Z').getUTCDay();
  if (weekday === 0 || weekday === 6) continue;
  s.children.forEach((child, index) => {
   if (child.plan === dailyPlan) return;
   const pattern = (index + n) % 14;
   const status = pattern === 0 ? 'Болезнь' : pattern === 1 ? 'По заявлению' : pattern === 2 ? 'Нет причины' : 'Присутствует';
   s.attendance.push({childId:child.id, date:day, status});
  });
 }
 s.children.forEach((c,i)=>{
  s.attendance.push({childId:c.id,date:d,status:i===2?'Пробный день':i===7?'По заявлению':'Присутствует'});
  reconcileTuition(s,c,m,tuitionPeriod(s,c,m),'demo-charge',c.plan===dailyPlan?d:m+'-01',true);
  if(i!==2&&i!==7){
   const method = ['Наличные','Перевод','Карта','Click','Payme'][i%5];
   s.ledger.push({id:'pa'+i,type:'payment',childId:c.id,amount:i===0?60000:i===4?1500000:c.fee-c.discount,date:i===0?d:m+'-05',method,note:i===0?'Частичная оплата (пример)':'Оплата за месяц',category:'Обучение'});
  }
 });
 s.staff=s.groups.map((g,i)=>({id:'s'+i,name:g.teacher,role:'Воспитатель',phone:'',salary:4500000,status:'Работает',schedule:'08:00–18:00'}));
 s.ledger.push({id:'exp1',type:'expense',amount:1800000,date:m+'-06',method:'Наличные',category:'Продукты',note:'Закупка продуктов (пример)'},{id:'exp2',type:'expense',amount:6500000,date:m+'-03',method:'Перевод',category:'Аренда',note:'Аренда (пример)'});
 s.products=[{id:'p1',name:'Рис',unit:'кг',minimum:5,category:'Крупы и мука'},{id:'p2',name:'Молоко',unit:'л',minimum:10,category:'Молочные продукты'},{id:'p3',name:'Яблоки',unit:'кг',minimum:5,category:'Овощи и фрукты'},
  {id:'h1',name:'Жидкое мыло',unit:'л',minimum:3,store:'household',category:'Моющие средства'},{id:'h2',name:'Средство для мытья посуды',unit:'шт',minimum:4,store:'household',category:'Моющие средства'},{id:'h3',name:'Бумажные полотенца',unit:'упак.',minimum:6,store:'household',category:'Средства гигиены'}];
 s.stock=s.products.map((p,i)=>({id:'st'+i,productId:p.id,kind:'in',qty:[18,8,12,10,3,12][i],price:[18000,12000,16000,22000,15000,28000][i],date:d,note:'Пример поступления'}));
 // today's kitchen and cleaning: what «Маржа» shows as eaten that day
 s.stock.push(...[['p2',4,12000],['p3',2,16000],['h3',2,28000]].map(([productId,qty,price],i)=>({id:'so'+i,productId,kind:'out',qty,price,date:d,note:'Пример списания'})));
 s.menus=[{id:'menu1',name:'Меню на сегодня',date:d,breakfast:'Овсяная каша, чай, хлеб',lunch:'Овощной суп, плов, салат',snack:'Яблоко, йогурт',dinner:'Картофельное пюре с котлетой'}];return s;
}
