// A small writer of real Excel files (.xlsx) in the browser, with no library: several sheets, merged cells,
// column widths, a frozen header, bold yellow headings, borders and "1 234 567" number format.
// The file is a ZIP of XML parts stored without compression.
export type XStyle = 'title' | 'sub' | 'head' | 'text' | 'num' | 'totalText' | 'totalNum' | 'plain';
export type XCell = string | number | null | undefined | {v: string | number | null | undefined; s?: XStyle};
export type XSheet = {name: string; rows: XCell[][]; widths?: number[]; merges?: string[]; freezeRows?: number};

const styleIndex: Record<XStyle, number> = {plain: 0, head: 1, num: 2, text: 3, totalNum: 4, title: 5, totalText: 6, sub: 7};
const esc = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function columnName(index: number) {
  let name = '', n = index + 1;
  while (n > 0) { const r = (n - 1) % 26; name = String.fromCharCode(65 + r) + name; n = Math.floor((n - 1) / 26); }
  return name;
}
export const cellRef = (row: number, col: number) => columnName(col) + (row + 1);

// Excel refuses sheet names longer than 31 characters, with []:*?/\ in them, or repeated.
export function sheetNames(names: string[]) {
  const used = new Set<string>();
  return names.map((raw, i) => {
    let base = raw.replace(/[\[\]:*?\/\\]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'List ' + (i + 1);
    let name = base, k = 2;
    while (used.has(name.toLowerCase())) { const tail = ' (' + k++ + ')'; name = base.slice(0, 31 - tail.length) + tail; }
    used.add(name.toLowerCase());
    return name;
  });
}

function sheetXml(sheet: XSheet) {
  const cols = sheet.widths?.length
    ? '<cols>' + sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>' : '';
  const freeze = sheet.freezeRows
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.freezeRows}" topLeftCell="${cellRef(sheet.freezeRows, 0)}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  const rows = sheet.rows.map((row, r) => {
    const cells = row.map((raw, c) => {
      const cell = raw !== null && typeof raw === 'object' ? raw : {v: raw};
      const s = styleIndex[cell.s ?? (typeof cell.v === 'number' ? 'num' : 'text')];
      const ref = cellRef(r, c), v = cell.v;
      if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
      if (v === null || v === undefined || v === '') return `<c r="${ref}" s="${s}"/>`;
      return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
    }).join('');
    return `<row r="${r + 1}">${cells}</row>`;
  }).join('');
  const merges = sheet.merges?.length ? `<mergeCells count="${sheet.merges.length}">` + sheet.merges.map(m => `<mergeCell ref="${m}"/>`).join('') + '</mergeCells>' : '';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + freeze + '<sheetFormatPr defaultRowHeight="15"/>' + cols + `<sheetData>${rows}</sheetData>` + merges
    + '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="landscape" paperSize="9" fitToHeight="0"/></worksheet>';
}

const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  + '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0"/></numFmts>'
  + '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF555555"/><name val="Calibri"/></font></fonts>'
  + '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
  + '<fill><patternFill patternType="solid"><fgColor rgb="FFFFE699"/><bgColor indexed="64"/></patternFill></fill>'
  + '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>'
  + '<border><left style="thin"><color rgb="FF808080"/></left><right style="thin"><color rgb="FF808080"/></right><top style="thin"><color rgb="FF808080"/></top><bottom style="thin"><color rgb="FF808080"/></bottom><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="8">'
  + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
  + '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>'
  + '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'
  + '<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>'
  + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>'
  + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

export function xlsxParts(sheets: XSheet[]): [string, string][] {
  const names = sheetNames(sheets.map(s => s.name));
  return [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '</Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      + names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', styles],
    ...sheets.map((sheet, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sheet)]),
  ];
}

let crcTable: Uint32Array | undefined;
function crc32(bytes: Uint8Array) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// A ZIP archive with the files stored as they are (method 0).
export function zip(files: [string, string | Uint8Array][]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const entries = files.map(([name, data]) => ({name: enc.encode(name), data: typeof data === 'string' ? enc.encode(data) : data}));
  const size = entries.reduce((v, e) => v + 30 + e.name.length + e.data.length + 46 + e.name.length, 0) + 22;
  const out = new Uint8Array(new ArrayBuffer(size)), view = new DataView(out.buffer);
  let at = 0;
  const offsets: number[] = [], crcs: number[] = [];
  const DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1;
  for (const e of entries) {
    offsets.push(at); const crc = crc32(e.data); crcs.push(crc);
    view.setUint32(at, 0x04034b50, true); view.setUint16(at + 4, 20, true); view.setUint16(at + 6, 0x0800, true); view.setUint16(at + 8, 0, true);
    view.setUint16(at + 10, 0, true); view.setUint16(at + 12, DOS_DATE, true); view.setUint32(at + 14, crc, true);
    view.setUint32(at + 18, e.data.length, true); view.setUint32(at + 22, e.data.length, true);
    view.setUint16(at + 26, e.name.length, true); view.setUint16(at + 28, 0, true);
    out.set(e.name, at + 30); out.set(e.data, at + 30 + e.name.length);
    at += 30 + e.name.length + e.data.length;
  }
  const central = at;
  entries.forEach((e, i) => {
    view.setUint32(at, 0x02014b50, true); view.setUint16(at + 4, 20, true); view.setUint16(at + 6, 20, true); view.setUint16(at + 8, 0x0800, true);
    view.setUint16(at + 10, 0, true); view.setUint16(at + 12, 0, true); view.setUint16(at + 14, DOS_DATE, true); view.setUint32(at + 16, crcs[i], true);
    view.setUint32(at + 20, e.data.length, true); view.setUint32(at + 24, e.data.length, true); view.setUint16(at + 28, e.name.length, true);
    view.setUint16(at + 30, 0, true); view.setUint16(at + 32, 0, true); view.setUint16(at + 34, 0, true); view.setUint16(at + 36, 0, true);
    view.setUint32(at + 38, 0, true); view.setUint32(at + 42, offsets[i], true);
    out.set(e.name, at + 46); at += 46 + e.name.length;
  });
  view.setUint32(at, 0x06054b50, true); view.setUint16(at + 4, 0, true); view.setUint16(at + 6, 0, true);
  view.setUint16(at + 8, entries.length, true); view.setUint16(at + 10, entries.length, true);
  view.setUint32(at + 12, at - central, true); view.setUint32(at + 16, central, true); view.setUint16(at + 20, 0, true);
  return out;
}

export const xlsx = (sheets: XSheet[]) => zip(xlsxParts(sheets));
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
