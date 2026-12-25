'use client';

import { useState } from 'react';
import { Download, Flower2, MoreHorizontal, Plus, Search } from 'lucide-react';
import { useInterface } from '../lib/language';
import { lastInPrice, productGroup, productGroupKey, productGroupLabel, productStore, stockBalance, type Row, type State, type Store } from '../lib/model';
import { amountText, moveAmountText, moveSum, packSize, packsText, packText, productUnit } from '../lib/units';

// The food warehouse and the household warehouse are the same screen over different products.
export const warehouseText = {
  food: {
    title: 'Склад продуктов', sub: 'Поступления, списания и минимальные остатки', add: 'Новый продукт',
    writeOff: 'Списать продукты', item: 'Продукт', editItem: 'Изменить продукт', search: 'Название продукта',
    empty: 'Добавьте продукты для учёта склада', moves: 'Движение продуктов',
  },
  household: {
    title: 'Хозяйственный склад', sub: 'Хозтовары: поступления, списания и минимальные остатки', add: 'Новый товар',
    writeOff: 'Списать товары', item: 'Товар', editItem: 'Изменить товар', search: 'Название товара',
    empty: 'Добавьте хозтовары для учёта склада', moves: 'Движение хозтоваров',
  },
} as const;

const ungrouped = '\u0000none';

export function Warehouse({s, store, canWrite, onAdd, onEdit, onMove, onExport}: {
  s: State; store: Store; canWrite: boolean;
  onAdd: () => void; onEdit: (product: Row) => void; onMove: (kind: 'in' | 'out', productId?: string) => void;
  onExport: (headings: string[], rows: (string | number)[][]) => void;
}) {
  const {tr, money, language} = useInterface();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [status, setStatus] = useState('');
  const [only, setOnly] = useState('');
  const text = warehouseText[store];

  const products = s.products.filter(product => productStore(product) === store);
  const groups = new Map<string, {name: string; count: number}>();
  let withoutGroup = 0;
  for (const product of products) {
    const name = productGroup(product);
    if (!name) { withoutGroup++; continue; }
    const key = productGroupKey(name), known = groups.get(key);
    if (known) known.count++; else groups.set(key, {name, count: 1});
  }
  // A group picked earlier can disappear after an edit; then the filter falls back to "all".
  const chosen = group === ungrouped ? (withoutGroup ? group : '') : groups.has(group) ? group : '';
  const low = (product: Row) => stockBalance(s, product.id) < product.minimum;
  const wanted = query.trim().toLowerCase();
  const shown = products.filter(product => {
    const name = productGroup(product);
    if (chosen && (chosen === ungrouped ? Boolean(name) : productGroupKey(name) !== chosen)) return false;
    if (status && (status === 'low') !== low(product)) return false;
    return !wanted || String(product.name).toLowerCase().includes(wanted);
  });
  const shownIds = new Set(shown.map(product => product.id));
  const focused = only && shownIds.has(only) ? products.find(product => product.id === only) : undefined;
  const moves = s.stock.filter(move => focused ? move.productId === focused.id : shownIds.has(move.productId)).reverse();
  const total = (kind: string) => moves.filter(move => move.kind === kind).reduce((sum, move) => sum + moveSum(move), 0);
  const productOf = (id: string) => products.find(product => product.id === id);
  // the balance as a person reads it: «600 г · 2 пачка»
  const left = (product: Row) => { const q = stockBalance(s, product.id), packs = packsText(product, q, tr); return amountText(product, q, tr) + (packs && q > 0 ? ' · ' + packs : ''); };
  const perUnit = (product: Row | undefined, price: number) => money(Math.round(price)) + tr(' сум') + ' / ' + tr(productUnit(product));
  const groupLabel = (product: Row) => productGroup(product) ? productGroupLabel(productGroup(product), language) : '';
  const filtered = Boolean(chosen || status || wanted);

  function exportList() {
    onExport(['Наименование', 'Группа', 'Остаток', 'Единица измерения', 'Минимум', 'Цена прихода', 'Стоимость остатка', 'Статус'],
      shown.map(product => [product.name, groupLabel(product), stockBalance(s, product.id), tr(product.unit ?? ''), product.minimum,
        Math.round(lastInPrice(s, product.id)), Math.round(stockBalance(s, product.id) * lastInPrice(s, product.id)), tr(low(product) ? 'Нужно заказать' : 'В наличии')]));
  }

  return <>
    <section className="panel">
      <div className="toolbar">
        <div className="search"><Search size={17}/><input placeholder={tr(text.search)} aria-label={tr(text.search)} value={query} onChange={e => setQuery(e.target.value)}/></div>
        <select value={chosen} onChange={e => setGroup(e.target.value)} aria-label={tr('Группа товаров')}>
          <option value="">{tr('Все группы')} ({products.length})</option>
          {[...groups].map(([key, {name, count}]) => <option key={key} value={key}>{productGroupLabel(name, language)} ({count})</option>)}
          {withoutGroup > 0 && groups.size > 0 && <option value={ungrouped}>{tr('Без группы')} ({withoutGroup})</option>}
        </select>
        <select value={status} onChange={e => setStatus(e.target.value)} aria-label={tr('Статус')}>
          <option value="">{tr('Все')}</option>
          <option value="low">{tr('Нужно заказать')}</option>
          <option value="ok">{tr('В наличии')}</option>
        </select>
        {canWrite && <button className="primary" onClick={() => onMove('in')}><Plus size={16}/>{tr('Поступление')}</button>}
        {canWrite && <button onClick={() => onMove('out')}>{tr(text.writeOff)}</button>}
        {products.length > 0 && <button onClick={exportList}><Download size={16}/>{tr('Экспорт')}</button>}
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>{tr(text.item)}</th><th>{tr('Группа товаров')}</th><th>{tr('Остаток')}</th><th>{tr('Минимум')}</th><th>{tr('Цена прихода')}</th><th>{tr('Статус')}</th><th></th></tr></thead>
          <tbody>{shown.map(product => <tr key={product.id} className={focused?.id === product.id ? 'selected' : ''}>
            <td><button className="textbtn" type="button" title={tr('Показать приход и списание этого товара')} onClick={() => setOnly(focused?.id === product.id ? '' : product.id)}><strong>{product.name}</strong></button>{packSize(product) > 0 && <small className="muted block">{tr(product.packName || 'упак.')} = {packText(product, tr)}</small>}</td>
            <td>{groupLabel(product) || <span className="muted">—</span>}</td>
            <td>{left(product)}</td>
            <td>{product.minimum} {tr(product.unit ?? '')}</td>
            <td>{lastInPrice(s, product.id) ? perUnit(product, lastInPrice(s, product.id)) : <span className="muted">—</span>}</td>
            <td><span className={'badge ' + (low(product) ? 'orange' : 'green')}>{tr(low(product) ? 'Нужно заказать' : 'В наличии')}</span></td>
            <td>{canWrite && <span className="rowactions"><button className="textbtn" type="button" onClick={() => onMove('in', product.id)}>{tr('Приход')}</button><button className="textbtn" type="button" disabled={stockBalance(s, product.id) <= 0} onClick={() => onMove('out', product.id)}>{tr('Списание')}</button><button className="iconbtn" onClick={() => onEdit(product)} aria-label={tr(text.editItem)}><MoreHorizontal/></button></span>}</td>
          </tr>)}</tbody>
        </table>
        {!products.length && <div className="empty"><Flower2 size={34}/><h3>{tr(text.empty)}</h3>
          {canWrite && <p>{tr('Добавьте первую запись, чтобы начать учёт')}</p>}
          {canWrite && <button className="primary" onClick={onAdd}><Plus size={16}/>{tr(text.add)}</button>}
        </div>}
        {products.length > 0 && !shown.length && <div className="empty"><h3>{tr('По выбранному фильтру ничего не найдено')}</h3>
          <button onClick={() => { setQuery(''); setGroup(''); setStatus(''); }}>{tr('Сбросить фильтр')}</button>
        </div>}
      </div>
    </section>
    <section className="panel spaceabove">
      <div className="panelhead"><h3>{tr(text.moves)}{focused ? ': ' + focused.name : ''}</h3>{focused ? <button className="textbtn" type="button" onClick={() => setOnly('')}>{tr('Показать все товары')}</button> : filtered && <small className="muted">{tr('по выбранному фильтру')}</small>}</div>
      {moves.length > 0 && <div className="stocktotals"><span>{tr('Приход на сумму')}: <strong>{money(total('in'))}{tr(' сум')}</strong></span><span>{tr('Списано на сумму')}: <strong>{money(total('out'))}{tr(' сум')}</strong></span></div>}
      <div className="tablewrap">
        <table>
          <thead><tr><th>{tr('Дата')}</th><th>{tr(text.item)}</th><th>{tr('Операция')}</th><th>{tr('Количество')}</th><th>{tr('Цена за единицу')}</th><th>{tr('Сумма')}</th><th>{tr('Примечание')}</th></tr></thead>
          <tbody>{moves.map(move => <tr key={move.id}>
            <td>{move.date}</td><td>{productOf(move.productId)?.name}</td>
            <td>{tr(move.kind === 'in' ? 'Приход' : 'Списание')}</td><td>{moveAmountText(productOf(move.productId), move, tr)}{move.entered?.key === 'pack' && <small className="muted block">= {amountText(productOf(move.productId), move.qty, tr)}</small>}</td><td>{perUnit(productOf(move.productId), move.price)}</td><td>{money(moveSum(move))}{tr(' сум')}</td><td>{move.note}</td>
          </tr>)}
          {moves.length > 0 && <><tr className="totalrow"><td>{tr('Итого')}: {tr('Приход')}</td><td></td><td></td><td></td><td></td><td>{money(total('in'))}{tr(' сум')}</td><td></td></tr>
            <tr className="totalrow"><td>{tr('Итого')}: {tr('Списание')}</td><td></td><td></td><td></td><td></td><td>{money(total('out'))}{tr(' сум')}</td><td></td></tr></>}</tbody>
        </table>
      </div>
    </section>
    <p className="muted hint">{tr('Приход на склад не создаёт кассовый расход автоматически. Оплату поставщику внесите в разделе «Расходы».')}</p>
  </>;
}
