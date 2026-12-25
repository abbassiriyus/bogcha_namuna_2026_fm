import { balance, lastInPrice, productStore, stockBalance, type Row, type State } from './model.ts';
import { moveSum, roundQty } from './units.ts';

// Reports built on demand for a period (from - to, both included) and downloaded as CSV for Excel.
// Every report is a table: headings, rows, and the columns whose text is an interface word to translate.
export type ReportKind = 'attendance' | 'stockFood' | 'stockHousehold' | 'stockMoves' | 'stockNow' | 'accounts' | 'left' | 'finance';
// notes: columns holding ledger comments, translated like the account's own comment column.
export type Report = { title: string; headings: string[]; rows: (string | number)[][]; translate?: number[]; notes?: number[]; total?: (string | number)[] };
export type ReportOptions = { from: string; to: string; groupId?: string; today: string };

export const reportKinds: { id: ReportKind; title: string; period: boolean; needs: string[] }[] = [
  { id: 'attendance', title: 'Посещаемость за период', period: true, needs: ['attendance'] },
  { id: 'stockFood', title: 'Склад продуктов: оборот за период', period: true, needs: ['stock'] },
  { id: 'stockHousehold', title: 'Хозяйственный склад: оборот за период', period: true, needs: ['supplies'] },
  { id: 'stockMoves', title: 'Склады: все движения за период', period: true, needs: ['stock', 'supplies'] },
  { id: 'stockNow', title: 'Склады: текущие остатки', period: false, needs: ['stock', 'supplies'] },
  { id: 'accounts', title: 'Расчёты с родителями: остатки и долги', period: false, needs: ['finance'] },
  { id: 'left', title: 'Выбывшие дети с остатком или долгом', period: false, needs: ['finance'] },
  { id: 'finance', title: 'Финансовые операции за период', period: true, needs: ['finance'] },
];

const within = (date: string, o: ReportOptions) => date >= o.from && date <= o.to;
const groupName = (s: State, id: string) => s.groups.find(g => g.id === id)?.name ?? '—';
const storeName = (product: Row | undefined) => productStore(product) === 'household' ? 'Хозяйственный склад' : 'Склад продуктов';
const operation: Record<string, string> = {
  charge: 'Начисление', payment: 'Оплата', credit: 'Перерасчёт / скидка', refund: 'Возврат', expense: 'Расход',
  salary: 'Начисление зарплаты', salarypay: 'Выплата зарплаты',
};
const marks = ['Присутствует', 'Пробный день', 'Болезнь', 'По заявлению', 'Нет причины'] as const;

function attendance(s: State, o: ReportOptions): Report {
  const children = s.children.filter(c => !o.groupId || c.groupId === o.groupId);
  const rows = children.map(child => {
    const own = s.attendance.filter(a => a.childId === child.id && within(a.date, o));
    const count = marks.map(m => own.filter(a => a.status === m).length);
    return [child.name, groupName(s, child.groupId), child.status, ...count, count.reduce((a, b) => a + b, 0)];
  }).filter(row => Number(row.at(-1)) > 0 || row[2] === 'Посещает');
  const total = ['Итого', '', '', ...marks.map((_, i) => rows.reduce((sum, r) => sum + Number(r[3 + i]), 0)), rows.reduce((sum, r) => sum + Number(r.at(-1)), 0)];
  return { title: 'Посещаемость за период', headings: ['Ребёнок', 'Группа', 'Статус', 'Пришёл', 'Пробный день', 'Болезнь', 'По заявлению', 'Нет причины', 'Всего отметок'], rows, translate: [2], total };
}

function turnover(s: State, o: ReportOptions, store: 'food' | 'household'): Report {
  const products = s.products.filter(p => productStore(p) === store);
  const rows = products.map(product => {
    const moves = s.stock.filter(m => m.productId === product.id);
    const before = moves.filter(m => m.date < o.from).reduce((v, m) => v + (m.kind === 'in' ? m.qty : -m.qty), 0);
    const inside = moves.filter(m => within(m.date, o));
    const sumOf = (kind: string, f: (m: Row) => number) => inside.filter(m => m.kind === kind).reduce((v, m) => v + f(m), 0);
    const inQty = sumOf('in', m => m.qty), outQty = sumOf('out', m => m.qty);
    const end = roundQty(before + inQty - outQty);
    return [product.name, product.category ?? '', product.unit ?? '', roundQty(before), roundQty(inQty), sumOf('in', moveSum),
      roundQty(outQty), sumOf('out', moveSum), end, Math.round(end * lastInPrice(s, product.id))];
  });
  const add = (i: number) => rows.reduce((sum, r) => sum + Number(r[i]), 0);
  return {
    title: store === 'household' ? 'Хозяйственный склад: оборот за период' : 'Склад продуктов: оборот за период',
    headings: ['Наименование', 'Группа товаров', 'Единица измерения', 'Остаток на начало', 'Приход', 'Приход, сум', 'Списание', 'Списание, сум', 'Остаток на конец', 'Стоимость остатка, сум'],
    rows, translate: [1, 2], total: ['Итого', '', '', '', '', add(5), '', add(7), '', add(9)],
  };
}

function stockMoves(s: State, o: ReportOptions, stores: Set<string>): Report {
  const rows = s.stock.filter(m => within(m.date, o)).map(m => ({ m, p: s.products.find(p => p.id === m.productId) }))
    .filter(({ p }) => p && stores.has(productStore(p)))
    .sort((a, b) => a.m.date.localeCompare(b.m.date))
    .map(({ m, p }) => [m.date, storeName(p), p!.name, m.kind === 'in' ? 'Приход' : 'Списание', m.qty, p!.unit ?? '', Math.round(m.price * 100) / 100, moveSum(m), m.note ?? '']);
  return { title: 'Склады: все движения за период', headings: ['Дата', 'Склад', 'Наименование', 'Операция', 'Количество', 'Единица измерения', 'Цена за единицу', 'Сумма', 'Примечание'], rows, translate: [1, 3, 5] };
}

function stockNow(s: State, stores: Set<string>): Report {
  const rows = s.products.filter(p => stores.has(productStore(p))).map(p => {
    const left = stockBalance(s, p.id), price = lastInPrice(s, p.id);
    return [storeName(p), p.name, p.category ?? '', left, p.unit ?? '', p.minimum ?? 0, Math.round(price * 100) / 100, Math.round(left * price), left < (p.minimum ?? 0) ? 'Нужно заказать' : 'В наличии'];
  });
  return { title: 'Склады: текущие остатки', headings: ['Склад', 'Наименование', 'Группа товаров', 'Остаток', 'Единица измерения', 'Минимум', 'Цена прихода', 'Стоимость остатка, сум', 'Статус'], rows, translate: [0, 2, 4, 8], total: ['Итого', '', '', '', '', '', '', rows.reduce((v, r) => v + Number(r[7]), 0), ''] };
}

function accounts(s: State, o: ReportOptions, onlyLeft: boolean): Report {
  const rows = s.children.filter(c => (!o.groupId || c.groupId === o.groupId) && (!onlyLeft || c.status === 'Выбыл'))
    .map(c => ({ c, b: balance(s, c.id) })).filter(({ b }) => !onlyLeft || b !== 0)
    .sort((x, y) => y.b - x.b)
    .map(({ c, b }) => [c.name, groupName(s, c.groupId), c.status, c.parent ?? '', c.phone ?? '', b < 0 ? -b : 0, b > 0 ? b : 0]);
  return {
    title: onlyLeft ? 'Выбывшие дети с остатком или долгом' : 'Расчёты с родителями: остатки и долги',
    headings: ['Ребёнок', 'Группа', 'Статус', 'Родитель', 'Телефон', 'Остаток (аванс), сум', 'Долг, сум'], rows, translate: [2],
    total: ['Итого', '', '', '', '', rows.reduce((v, r) => v + Number(r[5]), 0), rows.reduce((v, r) => v + Number(r[6]), 0)],
  };
}

function finance(s: State, o: ReportOptions): Report {
  const who = (l: Row) => l.childId ? s.children.find(c => c.id === l.childId)?.name ?? '—' : l.staffId ? s.staff.find(x => x.id === l.staffId)?.name ?? '—' : '';
  const rows = s.ledger.filter(l => within(l.date, o)).slice().sort((a, b) => a.date.localeCompare(b.date))
    .map(l => [l.date, operation[l.type] ?? l.type, who(l), l.amount, l.method ?? '', l.category ?? '', l.note ?? '', l.void ? 'Да' : 'Нет']);
  const add = (types: string[]) => s.ledger.filter(l => within(l.date, o) && !l.void && types.includes(l.type)).reduce((v, l) => v + l.amount, 0);
  return {
    title: 'Финансовые операции за период', headings: ['Дата', 'Операция', 'Ребёнок / сотрудник', 'Сумма', 'Тип оплаты', 'Категория', 'Комментарий', 'Отмена'],
    rows, translate: [1, 4, 5, 7], notes: [6], total: ['Поступления − выплаты', '', '', add(['payment']) - add(['expense', 'salarypay', 'refund']), '', '', '', ''],
  };
}

export function buildReport(s: State, kind: ReportKind, o: ReportOptions, stores: Set<string> = new Set(['food', 'household'])): Report {
  switch (kind) {
    case 'attendance': return attendance(s, o);
    case 'stockFood': return turnover(s, o, 'food');
    case 'stockHousehold': return turnover(s, o, 'household');
    case 'stockMoves': return stockMoves(s, o, stores);
    case 'stockNow': return stockNow(s, stores);
    case 'accounts': return accounts(s, o, false);
    case 'left': return accounts(s, o, true);
    case 'finance': return finance(s, o);
  }
}

// Children who left with money on their account (we owe them) or with a debt (they owe us).
export function leftChildren(s: State) {
  const rows = s.children.filter(c => c.status === 'Выбыл').map(child => ({ child, balance: balance(s, child.id) })).filter(r => r.balance !== 0);
  const owed = rows.filter(r => r.balance < 0).sort((a, b) => a.balance - b.balance);
  const debt = rows.filter(r => r.balance > 0).sort((a, b) => b.balance - a.balance);
  return { owed, debt, owedSum: owed.reduce((v, r) => v - r.balance, 0), debtSum: debt.reduce((v, r) => v + r.balance, 0) };
}
