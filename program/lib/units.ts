// Units of the warehouse. The stock of a product is always counted in its own unit (кг, л, шт …), but people buy and use it
// otherwise: butter comes in packs of 300 g and is taken out by the gram. A movement may be typed in the product's unit, in the
// small unit of it (г for кг, мл for л) or in packs (`product.pack` = how much of the product's unit is in one pack); it is
// kept in the product's unit, with what was typed beside it (`entered`) and the money of the line (`sum`), so 1 pack × 16 000
// stays 16 000 even when one kilogram costs 53 333,33. `entered` = {qty, key: 'pack' | 'small', factor}.
import type {Row} from './model';

export type UnitChoice = {key: string; label: string; factor: number};

// a unit → its group and how many of the group's base unit it holds
const measures: Record<string, {kind: string; factor: number}> = {
  'г': {kind: 'mass', factor: 0.001}, 'кг': {kind: 'mass', factor: 1},
  'мл': {kind: 'volume', factor: 0.001}, 'л': {kind: 'volume', factor: 1},
};
const smallOf: Record<string, string> = {'кг': 'г', 'л': 'мл'};
export const packNames = ['упак.', 'пачка', 'бутылка', 'банка', 'мешок', 'коробка', 'блок'];

/** Six decimals are enough for grams of a kilogram and hide the noise of 0.1 + 0.2. */
export const roundQty = (n: number) => Math.round(n * 1e6) / 1e6;
export const productUnit = (product: Row | undefined) => typeof product?.unit === 'string' && product.unit ? product.unit : 'шт';
export const packSize = (product: Row | undefined) => Number(product?.pack) > 0 ? Number(product!.pack) : 0;
export const packName = (product: Row | undefined) => typeof product?.packName === 'string' && product.packName.trim() ? product.packName.trim() : 'упак.';

/** An amount in one unit as an amount of another (г ↔ кг, мл ↔ л, the same unit as it is); undefined when they do not meet. */
export function convert(amount: number, from: string, to: string): number | undefined {
  if (from === to) return amount;
  const a = measures[from], b = measures[to];
  return a && b && a.kind === b.kind ? roundQty(amount * a.factor / b.factor) : undefined;
}

const plain = (n: number) => String(roundQty(n)).replace('.', ',');
/** An amount of a product in its unit, written as a person would: 0,3 кг → «300 г», 1,5 кг → «1,5 кг». */
export type Words = (text: string) => string;
const same: Words = text => text;
export function amountText(product: Row | undefined, qty: number, t: Words = same) {
  const unit = productUnit(product), small = smallOf[unit];
  if (small && qty > 0 && qty < 1) return `${plain(qty * 1000)} ${t(small)}`;
  return `${plain(qty)} ${t(unit)}`;
}
/** The size of one pack: «300 г». */
export const packText = (product: Row | undefined, t: Words = same) => packSize(product) ? amountText(product, packSize(product), t) : '';
/** How many packs an amount makes, when the product has packs: «2 пачка»; '' otherwise. */
export function packsText(product: Row | undefined, qty: number, t: Words = same) {
  const size = packSize(product);
  if (!size) return '';
  // whole packs as they are, a part of one to a tenth: «≈ 61,8 пачка»
  const packs = roundQty(qty / size), shown = Math.round(packs * 10) / 10;
  return `${shown === packs ? '' : '≈ '}${plain(shown)} ${t(packName(product))}`;
}

/** The ways an amount of this product may be typed: its unit, the small unit of it, a pack. */
export function unitChoices(product: Row | undefined, t: Words = same): UnitChoice[] {
  const unit = productUnit(product), out: UnitChoice[] = [{key: 'base', label: t(unit), factor: 1}];
  const size = packSize(product);
  if (size && size !== 1) out.unshift({key: 'pack', label: `${t(packName(product))} (${packText(product, t)})`, factor: size});
  if (smallOf[unit]) out.push({key: 'small', label: t(smallOf[unit]), factor: measures[smallOf[unit]].factor});
  return out;
}
export const unitChoice = (product: Row | undefined, key: string) => unitChoices(product).find(c => c.key === key) ?? unitChoices(product)[0];

/**
 * A movement as typed (amount in a chosen unit, price for that unit) → as kept: qty in the product's unit, price for one of
 * the product's unit, the money of the line and what was typed. `exactPrice` — the product's own price per unit, used when the
 * typed price is the one offered (a write-off at the receipt price must not lose kopecks to rounding per gram).
 */
export function movementOf(product: Row | undefined, amount: number, key: string, price: number, exactPrice?: number) {
  const choice = unitChoice(product, key), qty = roundQty(amount * choice.factor);
  const perUnit = exactPrice !== undefined ? exactPrice : price / choice.factor;
  const sum = Math.round(exactPrice !== undefined ? qty * exactPrice : amount * price);
  return {qty, price: perUnit, sum, ...(choice.key === 'base' ? {} : {entered: {qty: amount, key: choice.key, factor: choice.factor}})};
}

/** The money of a movement: kept since packs came; before that the quantity times the price. */
export const moveSum = (move: Row) => Number.isFinite(move.sum) ? Number(move.sum) : Math.round(Number(move.qty) * Number(move.price));
/** What a movement looked like when typed: «2 пачка (300 г)», else the amount in the product's unit. */
export function moveAmountText(product: Row | undefined, move: Row, t: Words = same) {
  const e = move.entered, unit = productUnit(product);
  if (e && Number.isFinite(e.qty) && e.key === 'pack' && Number(e.factor) > 0) return `${plain(e.qty)} ${t(packName(product))} × ${amountText(product, Number(e.factor), t)}`;
  if (e && Number.isFinite(e.qty) && e.key === 'small' && smallOf[unit]) return `${plain(e.qty)} ${t(smallOf[unit])}`;
  return amountText(product, Number(move.qty), t);
}
