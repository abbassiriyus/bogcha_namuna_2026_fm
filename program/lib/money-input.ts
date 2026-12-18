// Sums are typed with their thousands apart — «30 000 000», not «30000000» (the user, 18.12: «pul kiritiladigan joylarda
// adashmaslik uchun input ichida qancha yozganini ko'ra olishimiz kerak … 0larni sanash juda qiyin»). The field shows the
// groups while it is typed; the form still sends the plain number.

/** «30000000» → «30 000 000»: digits only, no leading zeros, a space every three digits from the right */
export const groupDigits = (value: unknown): string => {
  const n = typeof value === 'number' ? String(Math.round(value)) : String(value ?? '');
  return n.replace(/\D/g, '').replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
};

/** the number a grouped sum stands for («30 000 000» → 30000000; empty → 0) */
export const moneyValue = (value: unknown): number => Number(String(value ?? '').replace(/\D/g, '')) || 0;

/** the field's text grouped again after a key, the cursor kept after the same digit */
export function regroup(el: HTMLInputElement): string {
  const caret = el.selectionStart ?? el.value.length;
  const digitsBefore = el.value.slice(0, caret).replace(/\D/g, '').length;
  const next = groupDigits(el.value);
  if (next !== el.value) {
    el.value = next;
    let pos = 0;
    for (let seen = 0; pos < next.length && seen < digitsBefore; pos++) if (/\d/.test(next[pos])) seen++;
    try { el.setSelectionRange(pos, pos); } catch { /* not focused */ }
  }
  return next;
}
