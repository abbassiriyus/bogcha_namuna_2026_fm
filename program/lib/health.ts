// The nurse's morning check («Tibbiy ko'rik»): for each child and day the body temperature, the skin and the mouth.
// One record per child and day in state.health; the printed journal follows the paper form of the kindergarten:
// a row per child, and for each date three columns (temperature, skin, mouth), six dates to a sheet.
import type {Row, State} from './model.ts';

export const HIGH_TEMPERATURE = 37.1;
export const DATES_PER_SHEET = 6;
export const SHEET_ROWS = 30;
export const healthColumns = ['Температура тела', 'Кожа', 'Полость рта'] as const;

// '36,6' and '36.6' are both accepted; an empty field means "not measured".
export function parseTemperature(value: unknown): number | undefined | null {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!text) return undefined;
  const n = Number(text);
  return Number.isFinite(n) && n >= 34 && n <= 42.5 ? Math.round(n * 10) / 10 : null;
}
export const hot = (row?: Row) => typeof row?.temp === 'number' && row.temp >= HIGH_TEMPERATURE;

export function healthRecord(s: State, date: string, childId: string) {
  return s.health?.find(h => h.date === date && h.childId === childId);
}

export type HealthJournal = {children: Row[]; dates: string[]; cell: (date: string, childId: string) => Row | undefined};
// The journal of a period: children of the group (or the chosen ones) and the dates that have any record.
export function healthJournal(s: State, opts: {from: string; to: string; groupId?: string; childIds?: string[]}): HealthJournal {
  const chosen = opts.childIds?.length ? new Set(opts.childIds) : undefined;
  const records = (s.health ?? []).filter(h => h.date >= opts.from && h.date <= opts.to);
  const byKey = new Map(records.map(h => [h.date + ':' + h.childId, h]));
  const withRecords = new Set(records.map(h => h.childId));
  const children = s.children
    .filter(c => (!opts.groupId || c.groupId === opts.groupId) && (!chosen || chosen.has(c.id)) && (c.status === 'Посещает' || withRecords.has(c.id)))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ru'));
  const shown = new Set(children.map(c => c.id));
  const dates = [...new Set(records.filter(h => shown.has(h.childId)).map(h => h.date))].sort();
  return {children, dates, cell: (date, childId) => byKey.get(date + ':' + childId)};
}

export function sheets<T>(list: T[], size = DATES_PER_SHEET): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out.length ? out : [[]];
}

export const shortDate = (iso: string) => iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' + iso.slice(0, 4);
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]!);

// A printable page (A4 landscape) in the shape of the paper journal. Words come translated from the caller.
export function journalHtml(j: HealthJournal, words: {title: string; name: string; date: string; columns: readonly string[]; group: string; period: string; empty: string}) {
  const head = `<h1>${esc(words.title)}</h1><p class="meta">${esc(words.group)} · ${esc(words.period)}</p>`;
  const pages = sheets(j.dates).map(dates => {
    const rows = Math.max(SHEET_ROWS, j.children.length);
    let body = '';
    for (let i = 0; i < rows; i++) {
      const child = j.children[i];
      body += `<tr><td class="n">${i + 1}</td><td class="name">${child ? esc(child.name) : ''}</td>`;
      for (const date of dates) {
        const r = child ? j.cell(date, child.id) : undefined;
        const t = typeof r?.temp === 'number' ? r.temp.toFixed(1).replace('.', ',') : '';
        body += `<td class="${hot(r) ? 'hot' : ''}">${t}</td><td>${esc(r?.skin)}</td><td class="last">${esc(r?.mouth)}</td>`;
      }
      for (let k = dates.length; k < DATES_PER_SHEET; k++) body += '<td></td><td></td><td class="last"></td>';
      body += '</tr>';
    }
    const dateHeads = Array.from({length: DATES_PER_SHEET}, (_, k) => `<th colspan="3" class="last">${esc(words.date)}${dates[k] ? ': ' + shortDate(dates[k]) : ''}</th>`).join('');
    const colHeads = Array.from({length: DATES_PER_SHEET}, () => words.columns.map((c, i) => `<th class="v${i === 2 ? ' last' : ''}"><span>${esc(c.replace(/[‘’ʻʼ]/g, "'"))}</span></th>`).join('')).join('');
    return `<section class="sheet">${head}<table><colgroup><col class="n"><col class="name">${'<col>'.repeat(DATES_PER_SHEET * 3)}</colgroup>`
      + `<thead><tr><th rowspan="2" class="n">№</th><th rowspan="2" class="name">${esc(words.name)}</th>${dateHeads}</tr><tr>${colHeads}</tr></thead><tbody>${body}</tbody></table></section>`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(words.title)}</title><style>
@page{size:A4 landscape;margin:8mm}
*{box-sizing:border-box}body{margin:0;font:11px "Times New Roman",Times,serif;color:#000}
.sheet{page-break-after:always;padding:4px}.sheet:last-child{page-break-after:auto}
h1{font-size:15px;text-align:center;margin:0 0 2px}p.meta{text-align:center;margin:0 0 6px;font-size:12px}
table{border-collapse:collapse;width:100%;table-layout:fixed}
col.n{width:22px}col.name{width:190px}
th,td{border:1px solid #000;padding:1px 2px;height:17px;font-size:10.5px;text-align:center;overflow:hidden;white-space:nowrap}
th{font-weight:bold}th.v{height:74px;vertical-align:middle}
th.v span{display:inline-block;writing-mode:vertical-rl;transform:rotate(180deg);white-space:nowrap}
td.name{text-align:left}.last{border-right-width:2px}td.hot{font-weight:bold;text-decoration:underline}
.empty{padding:30px;text-align:center;font-size:14px}
@media screen{body{background:#eef1f7}.sheet{background:#fff;margin:12px auto;max-width:1120px;box-shadow:0 2px 10px #0002;padding:14px}}
</style></head><body>${j.children.length ? pages : `<p class="empty">${esc(words.empty)}</p>`}<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`;
}

// The same journal as a table for Excel.
export function journalRows(j: HealthJournal, words: {name: string; columns: readonly string[]}) {
  const head = ['№', words.name, ...j.dates.flatMap(d => words.columns.map(c => shortDate(d) + ' · ' + c))];
  const rows = j.children.map((c, i) => [String(i + 1), c.name, ...j.dates.flatMap(d => {
    const r = j.cell(d, c.id);
    return [typeof r?.temp === 'number' ? r.temp.toFixed(1).replace('.', ',') : '', r?.skin ?? '', r?.mouth ?? ''];
  })]);
  return [head, ...rows];
}
