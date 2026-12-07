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

// Style ids (cellXfs order in STYLES below)
const S = { text: 0, header: 1, money: 2, date: 3, int: 4, percent: 5, decimal: 6, bold: 7, inputText: 8, inputDecimal: 9, locked: 10 };

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd hh:mm"/><numFmt numFmtId="166" formatCode="#,##0.###"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF003C6C"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF6D5"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F3F5"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD0C38A"/></left><right style="thin"><color rgb="FFD0C38A"/></right><top style="thin"><color rgb="FFD0C38A"/></top><bottom style="thin"><color rgb="FFD0C38A"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="11">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment readingOrder="2" wrapText="1" vertical="top"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment readingOrder="2" vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment readingOrder="2"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyProtection="1"><alignment readingOrder="2" wrapText="1" vertical="top"/><protection locked="0"/></xf>
<xf numFmtId="166" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="0"/></xf>
<xf numFmtId="0" fontId="0" fillId="4" borderId="0" xfId="0" applyFill="1"><alignment readingOrder="2" wrapText="1" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function cell(ref, value, type, col = {}) {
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

function sheetXml({ columns, rows, protect }) {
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
      s.protect && s.rows.length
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
