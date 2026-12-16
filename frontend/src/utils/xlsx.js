// Minimal XLSX writer (no dependencies): several right-to-left sheets, a
// bold header row that stays frozen, money / integer / percent / date
// formats. The file is a ZIP (stored, no compression) of SpreadsheetML parts.

const enc = new TextEncoder();
const TZ = 'Africa/Cairo';

const esc = (v) =>
  String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // characters not allowed in XML 1.0
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

function colName(i) {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const wallFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit'
});

/** Excel serial date of the Cairo wall-clock time of an instant. */
function excelDate(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const p = Object.fromEntries(wallFmt.formatToParts(d).map((x) => [x.type, x.value]));
  const utc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return utc / 86400000 + 25569;
}

// Style ids (cellXfs order in STYLES below). 0..10 are used by the import
// templates; the report look (title, banded rows, totals) starts at 11.
const S = { text: 0, header: 1, money: 2, date: 3, int: 4, percent: 5, decimal: 6, bold: 7, inputText: 8, inputDecimal: 9, locked: 10 };
const KINDS = ['text', 'money', 'date', 'int', 'percent', 'decimal'];
const KIND_FMT = { text: 0, money: 167, date: 165, int: 3, percent: 10, decimal: 166 };
// variant 0 = plain row, 1 = banded row, 2 = totals row
const R = (variant, kind) => 11 + variant * KINDS.length + KINDS.indexOf(KINDS.includes(kind) ? kind : 'text');
const RS = { header: 11 + 3 * KINDS.length, title: 12 + 3 * KINDS.length, subtitle: 13 + 3 * KINDS.length, label: 14 + 3 * KINDS.length, totalLabel: 15 + 3 * KINDS.length };

// Brand: navy #0B1528, royal #1E40AF, cobalt #2563EB.
const reportXf = (variant, kind) => {
  const font = variant === 2 ? 4 : 0;
  const fill = variant === 1 ? 5 : variant === 2 ? 6 : 0;
  const border = variant === 2 ? 3 : 2;
  const fmt = KIND_FMT[kind];
  const align = kind === 'text' ? '<alignment readingOrder="2" vertical="center" wrapText="1"/>' : '<alignment readingOrder="2" vertical="center" horizontal="center"/>';
  return `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${align}</xf>`;
};
const REPORT_XFS = [
  ...[0, 1, 2].flatMap((v) => KINDS.map((k) => reportXf(v, k))),
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment readingOrder="2" horizontal="center" vertical="center" wrapText="1"/></xf>',
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment readingOrder="2" vertical="center"/></xf>',
  '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment readingOrder="2" vertical="center"/></xf>',
  '<xf numFmtId="0" fontId="4" fillId="7" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment readingOrder="2" vertical="center"/></xf>',
  '<xf numFmtId="0" fontId="4" fillId="6" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment readingOrder="2" vertical="center"/></xf>'
];
const XFS = [
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment readingOrder="2" wrapText="1" vertical="top"/></xf>',
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment readingOrder="2" vertical="center" wrapText="1"/></xf>',
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment readingOrder="2"/></xf>',
  '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyProtection="1"><alignment readingOrder="2" wrapText="1" vertical="top"/><protection locked="0"/></xf>',
  '<xf numFmtId="166" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="0"/></xf>',
  '<xf numFmtId="0" fontId="0" fillId="4" borderId="0" xfId="0" applyFill="1"><alignment readingOrder="2" wrapText="1" vertical="top"/></xf>',
  ...REPORT_XFS
];
const solid = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
const line = (style, rgb) => (style ? ` style="${style}"><color rgb="FF${rgb}"/>` : '/>');
const border = (l, r, t, b) =>
  `<border><left${line(...l)}${l[0] ? '</left>' : ''}<right${line(...r)}${r[0] ? '</right>' : ''}<top${line(...t)}${t[0] ? '</top>' : ''}<bottom${line(...b)}${b[0] ? '</bottom>' : ''}<diagonal/></border>`;
const thin = ['thin', 'DCE3F0'];
const none = [null];

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="167" formatCode="#,##0.00 &quot;ج.م&quot;"/><numFmt numFmtId="165" formatCode="yyyy/mm/dd hh:mm"/><numFmt numFmtId="166" formatCode="#,##0.###"/></numFmts>
<fonts count="5"><font><sz val="11"/><color rgb="FF1F2937"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="16"/><color rgb="FF0B1528"/><name val="Arial"/></font><font><sz val="10"/><color rgb="FF64748B"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FF0B1528"/><name val="Arial"/></font></fonts>
<fills count="8"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${solid('0B1528')}${solid('FFF6D5')}${solid('F1F3F5')}${solid('F4F7FD')}${solid('DCE7FD')}${solid('EEF3FB')}</fills>
<borders count="5"><border><left/><right/><top/><bottom/><diagonal/></border>${border(['thin', 'D0C38A'], ['thin', 'D0C38A'], ['thin', 'D0C38A'], ['thin', 'D0C38A'])}${border(thin, thin, thin, thin)}${border(thin, thin, ['medium', '1E40AF'], ['medium', '1E40AF'])}${border(['thin', '0B1528'], ['thin', '0B1528'], none, ['medium', '2563EB'])}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${XFS.length}">
${XFS.join('\n')}
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function cell(ref, value, type, col = {}, style = null) {
  if (style !== null) return styledCell(ref, value, type, style);
  if (col.input) {
    // Editable cell in a protected sheet: always written, even when empty.
    const style = type === 'decimal' || type === 'money' || type === 'int' ? S.inputDecimal : S.inputText;
    if (value === null || value === undefined || value === '') return `<c r="${ref}" s="${style}"/>`;
    if (style === S.inputDecimal && Number.isFinite(Number(value))) return `<c r="${ref}" s="${style}"><v>${Number(value)}</v></c>`;
    return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
  }
  if (value === null || value === undefined || value === '') return '';
  if (type === 'date') {
    const serial = excelDate(value);
    return serial === null ? '' : `<c r="${ref}" s="${S.date}"><v>${serial}</v></c>`;
  }
  if (type === 'money' || type === 'int' || type === 'percent' || type === 'decimal') {
    const n = Number(value);
    if (!Number.isFinite(n)) return '';
    return `<c r="${ref}" s="${S[type]}"><v>${n}</v></c>`;
  }
  return `<c r="${ref}" s="${col.shade ? S.locked : S.text}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
}

/** A report cell: the given style, empty cells still drawn (borders, banding). */
function styledCell(ref, value, type, style) {
  if (value === null || value === undefined || value === '') return `<c r="${ref}" s="${style}"/>`;
  if (type === 'date') {
    const serial = excelDate(value);
    return serial === null ? `<c r="${ref}" s="${style}"/>` : `<c r="${ref}" s="${style}"><v>${serial}</v></c>`;
  }
  if (type === 'money' || type === 'int' || type === 'percent' || type === 'decimal') {
    const n = Number(value);
    return Number.isFinite(n) ? `<c r="${ref}" s="${style}"><v>${n}</v></c>` : `<c r="${ref}" s="${style}"/>`;
  }
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
}

const textCell = (ref, value, style) => `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;

/** Column width from the longest value (Arabic text is wider than digits). */
function autoWidth(col, rows) {
  if (col.width) return col.width;
  const val = (row) => (typeof col.value === 'function' ? col.value(row) : row[col.key]);
  if (col.type === 'date') return 18;
  if (typeof col.type === 'function') return Math.max(String(col.header).length * 1.3 + 4, 20);
  if (col.type && col.type !== 'text') {
    const longest = rows.reduce((m, r) => Math.max(m, String(Math.round(Number(val(r)) || 0)).length), 0);
    return Math.max(String(col.header).length * 1.3 + 4, longest * 1.35 + (col.type === "money" ? 10 : 5), 12);
  }
  const longest = rows.slice(0, 500).reduce((m, r) => Math.max(m, String(val(r) ?? '').length), 0);
  return Math.min(48, Math.max(String(col.header).length * 1.3 + 4, longest * 1.1 + 3, 12));
}

/**
 * Report sheet: brand title and subtitle on top, a navy header row with a
 * filter, banded rows, a totals row for money and count columns, and a page
 * set to landscape and one page wide when printed.
 */
function reportSheetXml({ columns, rows, report, totals = true }) {
  const last = colName(Math.max(columns.length - 1, 0));
  const H = 4; // header row
  const first = H + 1;
  const end = H + rows.length;
  const cols = columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${autoWidth(c, rows).toFixed(1)}" customWidth="1"/>`).join('');
  const out = [];
  out.push(`<row r="1" ht="30" customHeight="1">${textCell('A1', report.title, RS.title)}</row>`);
  out.push(`<row r="2" ht="18" customHeight="1">${textCell('A2', report.subtitle || '', RS.subtitle)}</row>`);
  out.push(`<row r="${H}" ht="26" customHeight="1">${columns.map((c, i) => textCell(`${colName(i)}${H}`, c.header, RS.header)).join('')}</row>`);
  rows.forEach((row, r) => {
    const n = first + r;
    const variant = r % 2;
    const cells = columns
      .map((c, i) => {
        const value = typeof c.value === 'function' ? c.value(row) : row[c.key];
        const type = typeof c.type === 'function' ? c.type(row) : c.type;
        const style = c.label ? RS.label : R(variant, type || 'text');
        return cell(`${colName(i)}${n}`, value, type, c, style);
      })
      .join('');
    out.push(`<row r="${n}" ht="20" customHeight="1">${cells}</row>`);
  });
  const sums = columns.map((c) => totals && rows.length > 1 && (c.type === 'money' || c.type === 'int') && !c.noTotal);
  let lastRow = end;
  if (sums.some(Boolean)) {
    lastRow = end + 1;
    const cells = columns
      .map((c, i) => {
        const ref = `${colName(i)}${lastRow}`;
        if (i === 0) return textCell(ref, 'الإجمالي', RS.totalLabel);
        if (!sums[i]) return `<c r="${ref}" s="${R(2, 'text')}"/>`;
        const L = colName(i);
        let total = 0;
        rows.forEach((row) => {
          const v = Number(typeof c.value === 'function' ? c.value(row) : row[c.key]);
          if (Number.isFinite(v)) total += v;
        });
        return `<c r="${ref}" s="${R(2, c.type)}"><f>SUM(${L}${first}:${L}${end})</f><v>${Math.round(total * 100) / 100}</v></c>`;
      })
      .join('');
    out.push(`<row r="${lastRow}" ht="24" customHeight="1">${cells}</row>`);
  }
  const filter = rows.length ? `<autoFilter ref="A${H}:${last}${end}"/>` : '';
  const merges = columns.length > 1 ? `<mergeCells count="2"><mergeCell ref="A1:${last}1"/><mergeCell ref="A2:${last}2"/></mergeCells>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><tabColor rgb="FF1E40AF"/><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${last}${Math.max(lastRow, H)}"/>
<sheetViews><sheetView rightToLeft="1" showGridLines="0" workbookViewId="0"><pane ySplit="${H}" topLeftCell="A${first}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols>${cols}</cols>
<sheetData>${out.join('')}</sheetData>${filter}${merges}
<printOptions horizontalCentered="1"/>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
<headerFooter><oddFooter>&amp;Cوصلة — صفحة &amp;P من &amp;N</oddFooter></headerFooter>
</worksheet>`;
}

/**
 * Data validation for an input column:
 * { list: ['A','B','C'] } or { decimal: { min } }, plus prompt/error texts.
 */
function validationXml(v, sqref) {
  const msgs = `showInputMessage="1" showErrorMessage="1"${v.title ? ` promptTitle="${esc(v.title).slice(0, 32)}" errorTitle="${esc(v.title).slice(0, 32)}"` : ''}${v.prompt ? ` prompt="${esc(v.prompt).slice(0, 255)}"` : ''}${v.error ? ` error="${esc(v.error).slice(0, 255)}"` : ''}`;
  if (v.list) return `<dataValidation type="list" allowBlank="1" ${msgs} sqref="${sqref}"><formula1>"${esc(v.list.join(','))}"</formula1></dataValidation>`;
  if (v.decimal) return `<dataValidation type="decimal" operator="greaterThan" allowBlank="1" ${msgs} sqref="${sqref}"><formula1>${Number(v.decimal.min ?? 0)}</formula1></dataValidation>`;
  return '';
}

function sheetXml(sheet) {
  if (sheet.report) return reportSheetXml(sheet);
  const { columns, rows, protect } = sheet;
  const cols = columns
    .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || (c.type === 'text' || !c.type ? 22 : 14)}" customWidth="1"${c.hidden ? ' hidden="1"' : ''}/>`)
    .join('');
  const header = `<row r="1" ht="22" customHeight="1">${columns
    .map((c, i) => `<c r="${colName(i)}1" s="${S.header}" t="inlineStr"><is><t xml:space="preserve">${esc(c.header)}</t></is></c>`)
    .join('')}</row>`;
  const body = rows
    .map((row, r) => {
      const n = r + 2;
      const cells = columns.map((c, i) => cell(`${colName(i)}${n}`, typeof c.value === 'function' ? c.value(row) : row[c.key], c.type, c)).join('');
      return `<row r="${n}">${cells}</row>`;
    })
    .join('');
  const last = `${colName(Math.max(columns.length - 1, 0))}${rows.length + 1}`;
  // Protected sheet: only `input` columns can be typed in; filtering and
  // resizing columns stay allowed. No password (it only prevents mistakes;
  // the server never trusts the file anyway).
  const protection = protect
    ? '<sheetProtection sheet="1" objects="1" scenarios="1" formatColumns="0" formatRows="0" autoFilter="0" selectLockedCells="0" selectUnlockedCells="0"/>'
    : '';
  const filter = protect && rows.length ? `<autoFilter ref="A1:${last}"/>` : '';
  const validations = rows.length
    ? columns
        .map((c, i) => (c.validation ? validationXml(c.validation, `${colName(i)}2:${colName(i)}${rows.length + 1}`) : ''))
        .filter(Boolean)
    : [];
  const dv = validations.length ? `<dataValidations count="${validations.length}">${validations.join('')}</dataValidations>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:${last}"/>
<sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols>${cols}</cols>
<sheetData>${header}${body}</sheetData>${protection}${filter}${dv}
</worksheet>`;
}

const safeSheetName = (name, used) => {
  let base = String(name || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet';
  let candidate = base;
  let i = 2;
  while (used.has(candidate)) candidate = `${base.slice(0, 28)} ${i++}`;
  used.add(candidate);
  return candidate;
};

// ── ZIP (store) ──
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
  const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

  files.forEach(({ name, data }) => {
    const nameBytes = enc.encode(name);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, dosTime, true);
    cd.setUint16(14, dosDate, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, nameBytes.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  });

  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let pos = 0;
  all.forEach((c) => {
    out.set(c, pos);
    pos += c.length;
  });
  return out;
}

function filterNames(sheets) {
  const names = sheets
    .map((s, i) =>
      s.report && s.rows.length
        ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(s.name.replace(/'/g, "''"))}'!$A$4:$${colName(s.columns.length - 1)}$${s.rows.length + 4}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${esc(s.name.replace(/'/g, "''"))}'!$4:$4</definedName>`
        : s.protect && s.rows.length
          ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(s.name.replace(/'/g, "''"))}'!$A$1:$${colName(s.columns.length - 1)}$${s.rows.length + 1}</definedName>`
          : ''
    )
    .filter(Boolean);
  return names.length ? `<definedNames>${names.join('')}</definedNames>` : '';
}

/**
 * sheets: [{ name, protect?, columns: [{ header, key | value(row), type: 'text'|'money'|'int'|'decimal'|'percent'|'date', width, input?, hidden?, shade?, validation? }], rows }]
 * With `protect`, every cell is locked except `input` columns (shaded yellow).
 * Returns the .xlsx file bytes.
 */
export function buildXlsx(sheets) {
  const used = new Set();
  const named = sheets.map((s) => ({ ...s, name: safeSheetName(s.name, used) }));
  const files = [
    {
      name: '[Content_Types].xml',
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${named.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>`)
    },
    {
      name: '_rels/.rels',
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
    },
    {
      name: 'xl/workbook.xml',
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
${named.some((s) => s.protect) ? '<workbookProtection lockStructure="1"/>' : ''}<bookViews><workbookView/></bookViews>
<sheets>${named.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
${filterNames(named)}
</workbook>`)
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${named.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n')}
<Relationship Id="rId${named.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`)
    },
    { name: 'xl/styles.xml', data: enc.encode(STYLES) },
    ...named.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc.encode(sheetXml(s)) }))
  ];
  return zip(files);
}

export function xlsxBlob(sheets) {
  return new Blob([buildXlsx(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
