// One description of a report — title, tables with two-level headings, totals — turned either into an Excel file
// (each `sheet` its own list) or into a page to print / save as PDF. Numbers stay numbers in Excel.
import {cellRef, xlsx, type XCell, type XSheet} from './xlsx.ts';

export type DocValue = string | number | null;
export type DocHeadCell = {text: string; colspan?: number; rowspan?: number};
export type DocBlock = {sheet: string; caption?: string; head: DocHeadCell[][]; rows: DocValue[][]; total?: DocValue[]; widths?: number[]; newPage?: boolean};
export type Doc = {title: string; sub: string; blocks: DocBlock[]};

// Where each heading cell lands in the grid (rowspan / colspan), as Excel needs it.
export function headGrid(head: DocHeadCell[][]) {
  const taken = new Set<string>(), cells: {r: number; c: number; cell: DocHeadCell}[] = [];
  let width = 0;
  head.forEach((row, r) => {
    let c = 0;
    for (const cell of row) {
      while (taken.has(r + ':' + c)) c++;
      cells.push({r, c, cell});
      for (let i = 0; i < (cell.rowspan ?? 1); i++) for (let k = 0; k < (cell.colspan ?? 1); k++) taken.add((r + i) + ':' + (c + k));
      c += cell.colspan ?? 1; width = Math.max(width, c);
    }
  });
  return {cells, width};
}

export function docSheets(doc: Doc): XSheet[] {
  const bySheet = new Map<string, DocBlock[]>();
  for (const b of doc.blocks) (bySheet.get(b.sheet) ?? bySheet.set(b.sheet, []).get(b.sheet)!).push(b);
  return [...bySheet].map(([name, blocks]) => {
    const rows: XCell[][] = [[{v: doc.title, s: 'title'}], [{v: doc.sub, s: 'sub'}]], merges: string[] = [];
    let widths: number[] = [], freeze: number | undefined;
    for (const b of blocks) {
      rows.push([]);
      if (b.caption) rows.push([{v: b.caption, s: 'totalText'}]);
      const {cells, width} = headGrid(b.head), top = rows.length;
      for (let r = 0; r < b.head.length; r++) rows.push(Array.from({length: width}, () => ({v: '', s: 'head' as const})));
      for (const {r, c, cell} of cells) {
        rows[top + r][c] = {v: cell.text, s: 'head'};
        if ((cell.rowspan ?? 1) > 1 || (cell.colspan ?? 1) > 1) merges.push(cellRef(top + r, c) + ':' + cellRef(top + r + (cell.rowspan ?? 1) - 1, c + (cell.colspan ?? 1) - 1));
      }
      if (blocks.length === 1) freeze = rows.length;
      for (const row of b.rows) rows.push(row.map(v => ({v, s: typeof v === 'number' ? 'num' as const : 'text' as const})));
      if (b.total) rows.push(b.total.map(v => ({v, s: typeof v === 'number' ? 'totalNum' as const : 'totalText' as const})));
      if (b.widths && b.widths.length > widths.length) widths = b.widths;
    }
    return {name, rows, merges, widths, freezeRows: freeze};
  });
}
export const docXlsx = (doc: Doc) => xlsx(docSheets(doc));

const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const groupDigits = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const cell = (v: DocValue, tag: string) => `<${tag}${typeof v === 'number' ? ' class="n"' : ''}>${typeof v === 'number' ? (v ? groupDigits(v) : '') : esc(v)}</${tag}>`;

// A page that opens the print window by itself: «Save as PDF» there gives the PDF.
export function docHtml(doc: Doc, print = true) {
  const blocks = doc.blocks.map(b => `<section${b.newPage ? ' class="page"' : ''}>${b.caption ? `<h2>${esc(b.caption)}</h2>` : ''}<table><thead>`
    + b.head.map(row => '<tr>' + row.map(h => `<th${h.colspan ? ` colspan="${h.colspan}"` : ''}${h.rowspan ? ` rowspan="${h.rowspan}"` : ''}>${esc(h.text)}</th>`).join('') + '</tr>').join('')
    + '</thead><tbody>' + b.rows.map(r => '<tr>' + r.map(v => cell(v, 'td')).join('') + '</tr>').join('')
    + (b.total ? '<tr class="total">' + b.total.map(v => cell(v, 'td')).join('') + '</tr>' : '') + '</tbody></table></section>').join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>
@page{size:A4 landscape;margin:8mm}
*{box-sizing:border-box}body{margin:0;font:11px Arial,Helvetica,sans-serif;color:#000}
h1{font-size:16px;margin:0 0 2px}p.sub{margin:0 0 10px;color:#444}h2{font-size:13px;margin:12px 0 4px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #777;padding:2px 4px}
th{background:#ffe699;font-weight:bold;text-align:center;vertical-align:middle}td.n{text-align:right;white-space:nowrap}
tr.total td{background:#fff2cc;font-weight:bold}section{page-break-inside:auto}section.page{page-break-before:always}
thead{display:table-header-group}tr{page-break-inside:avoid}
@media screen{body{background:#eef1f7;padding:16px}.wrap{background:#fff;max-width:1200px;margin:0 auto;padding:18px;box-shadow:0 2px 10px #0002}}
</style></head><body><div class="wrap"><h1>${esc(doc.title)}</h1><p class="sub">${esc(doc.sub)}</p>${blocks}</div>`
    + (print ? '<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>' : '') + '</body></html>';
}
