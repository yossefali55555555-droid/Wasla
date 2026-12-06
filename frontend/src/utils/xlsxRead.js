// Minimal .xlsx reader (no dependencies): reads the first sheet as rows of
// text. Uses the browser's DecompressionStream for the ZIP entries.

const dec = new TextDecoder();

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('المتصفح ده قديم ومش بيقرا ملفات Excel. حدّث المتصفح أو انسخ البنود والزقها.');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Lists ZIP entries from the central directory. */
function zipEntries(buf) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('الملف ده مش Excel (.xlsx) سليم.');
  const count = view.getUint16(eocd + 10, true);
  let pos = view.getUint32(eocd + 16, true);
  const entries = new Map();
  for (let n = 0; n < count; n += 1) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = dec.decode(buf.subarray(pos + 46, pos + 46 + nameLen));
    entries.set(name, { method, compSize, localOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readEntry(buf, entry) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const p = entry.localOffset;
  const nameLen = view.getUint16(p + 26, true);
  const extraLen = view.getUint16(p + 28, true);
  const start = p + 30 + nameLen + extraLen;
  const data = buf.subarray(start, start + entry.compSize);
  if (entry.method === 0) return dec.decode(data);
  if (entry.method === 8) return dec.decode(await inflateRaw(data));
  throw new Error('نوع ضغط الملف مش مدعوم. احفظه تاني من Excel كـ .xlsx.');
}

const xml = (text) => new DOMParser().parseFromString(text, 'application/xml');
const colIndex = (ref) => {
  const letters = String(ref).replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** Returns the first sheet as an array of rows (arrays of strings). */
export async function readXlsxRows(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const entries = zipEntries(buf);

  // First sheet in workbook order.
  let sheetPath = 'xl/worksheets/sheet1.xml';
  try {
    const wb = xml(await readEntry(buf, entries.get('xl/workbook.xml')));
    const rels = xml(await readEntry(buf, entries.get('xl/_rels/workbook.xml.rels')));
    const first = wb.getElementsByTagName('sheet')[0];
    const rid = first?.getAttribute('r:id') || first?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const rel = [...rels.getElementsByTagName('Relationship')].find((r) => r.getAttribute('Id') === rid);
    if (rel) {
      const target = rel.getAttribute('Target').replace(/^\//, '');
      sheetPath = target.startsWith('xl/') ? target : `xl/${target}`;
    }
  } catch {
    /* fall back to sheet1 */
  }
  if (!entries.has(sheetPath)) throw new Error('مش لاقيين ورقة في ملف الـ Excel.');

  const shared = [];
  if (entries.has('xl/sharedStrings.xml')) {
    const doc = xml(await readEntry(buf, entries.get('xl/sharedStrings.xml')));
    for (const si of doc.getElementsByTagName('si')) {
      shared.push([...si.getElementsByTagName('t')].map((t) => t.textContent).join(''));
    }
  }

  const sheet = xml(await readEntry(buf, entries.get(sheetPath)));
  const rows = [];
  for (const row of sheet.getElementsByTagName('row')) {
    const cells = [];
    for (const c of row.getElementsByTagName('c')) {
      const idx = colIndex(c.getAttribute('r') || '');
      const type = c.getAttribute('t');
      let value = '';
      if (type === 's') value = shared[Number(c.getElementsByTagName('v')[0]?.textContent)] ?? '';
      else if (type === 'inlineStr') value = [...c.getElementsByTagName('t')].map((t) => t.textContent).join('');
      else value = c.getElementsByTagName('v')[0]?.textContent ?? '';
      cells[idx >= 0 ? idx : cells.length] = String(value).trim();
    }
    rows.push(Array.from(cells, (v) => v ?? ''));
  }
  return rows;
}

/** CSV (comma, semicolon or tab separated) → rows. */
export function readCsvRows(text) {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/)[0] || '';
  const sep = firstLine.includes('\t') ? '\t' : firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c));
}

const toNumber = (v) => {
  const n = Number(
    String(v ?? '')
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/٫/g, '.')
      .replace(/[,،٬\s]/g, '')
  );
  return Number.isFinite(n) ? n : NaN;
};
const norm = (s) => String(s || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase();

const HEADERS = {
  name: ['البند', 'بند', 'الصنف', 'صنف', 'الوصف', 'وصف', 'اسم البند', 'المنتج', 'الخامه', 'item', 'description', 'name'],
  quantity: ['الكميه', 'كميه', 'العدد', 'qty', 'quantity'],
  unit: ['الوحده', 'وحده', 'unit'],
  note: ['ملاحظات', 'ملاحظه', 'notes', 'note']
};

/**
 * Turns sheet rows into BOQ lines. Finds the header row (البند / الكمية /
 * الوحدة) anywhere in the first 15 rows; without one, uses columns A–C.
 */
export function rowsToLines(rows) {
  let headerAt = -1;
  let cols = { name: 0, quantity: 1, unit: 2, note: 3 };
  for (let r = 0; r < Math.min(rows.length, 15); r += 1) {
    const cells = rows[r].map(norm);
    const found = {};
    for (const [key, words] of Object.entries(HEADERS)) {
      const idx = cells.findIndex((c) => words.map(norm).some((w) => c === w || c.startsWith(`${w} `)));
      if (idx >= 0) found[key] = idx;
    }
    if (found.name !== undefined && found.quantity !== undefined) {
      headerAt = r;
      cols = { name: found.name, quantity: found.quantity, unit: found.unit ?? -1, note: found.note ?? -1 };
      break;
    }
  }
  const lines = [];
  rows.slice(headerAt + 1).forEach((row) => {
    const name = String(row[cols.name] ?? '').trim();
    const quantity = toNumber(row[cols.quantity]);
    if (!name || name.startsWith('مثال') || !(quantity > 0)) return;
    lines.push({
      name: name.slice(0, 200),
      quantity: Math.round(quantity * 1000) / 1000,
      unit: cols.unit >= 0 ? String(row[cols.unit] ?? '').trim().slice(0, 30) : '',
      note: cols.note >= 0 ? String(row[cols.note] ?? '').trim().slice(0, 200) : ''
    });
  });
  return lines;
}

/**
 * Pasted text: one item per line. Tab-separated (copied from Excel) uses
 * columns; otherwise "اسم البند  الكمية  الوحدة" with the last number as the
 * quantity.
 */
export function parsePasted(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  if (raw.includes('\t')) return rowsToLines(readCsvRows(raw));
  const lines = [];
  const UNIT = '(طن|شيكار[ةه]|كيس|اكياس|م3|م2|م³|م²|متر مكعب|متر مربع|متر|م\\.?ط|قطع[ةه]|لف[ةه]|كرتون[ةه]|لتر|جالون|علب[ةه]|عدد|رول)';
  const leadRe = new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*${UNIT}\\s+(.+)$`);
  const tailRe = /^(.*?)[\s:،,-]+(\d+(?:[.,]\d+)?)\s*([^\d\s][^\s]{0,14}(?:\s[^\d\s][^\s]{0,14})?)?$/;
  raw.split(/\r?\n/).forEach((line) => {
    const t = line
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/^\s*(?:[-•*]|\d+\s*[).:-])\s*/, '')
      .trim();
    if (!t) return;
    // "20 طن حديد 16": quantity and unit first.
    const lead = t.match(leadRe);
    if (lead) {
      lines.push({ name: lead[3].trim().slice(0, 200), quantity: toNumber(lead[1]), unit: lead[2], note: '' });
      return;
    }
    // "حديد 12 مم 20 طن" / "رمل: 50 م3": the last number is the quantity.
    const m = t.match(tailRe);
    if (m && m[1].trim()) lines.push({ name: m[1].trim().slice(0, 200), quantity: toNumber(m[2]), unit: (m[3] || '').trim().slice(0, 30), note: '' });
  });
  return lines.filter((l) => l.quantity > 0);
}
