// Excel templates built from the Wasla catalog. Every product is already a
// row (category, name and unit locked); the user only types in the yellow
// cells. A hidden "كود" column carries the catalog id, so reading the file
// back never depends on what's written in the name cells.

import { api } from '../services/api.js';
import { xlsxBlob } from './xlsx.js';
import { readXlsxRows } from './xlsxRead.js';

export const CODE_HEADER = 'كود المنتج (متعدلش)';
const ID_RE = /^[a-f0-9]{24}$/i;

/** All catalog items in one request, sorted by category then name. */
export async function loadCatalog() {
  const { items } = await api.get('/catalog/items');
  return [...items].sort((a, b) => a.categoryName.localeCompare(b.categoryName, 'ar') || a.name.localeCompare(b.name, 'ar'));
}

const productColumns = [
  { header: 'القسم', key: 'categoryName', width: 20, shade: true },
  { header: 'المنتج', key: 'name', width: 40, shade: true },
  { header: 'الوحدة', key: 'defaultUnit', width: 11, shade: true }
];
const codeColumn = { header: CODE_HEADER, key: 'id', width: 28, hidden: true };

const howTo = (lines) => ({
  name: 'طريقة الملء',
  columns: [{ header: 'إزاي تملا الملف', key: 'text', width: 95 }],
  rows: lines.map((text) => ({ text }))
});

export function supplierTemplate(items) {
  return xlsxBlob([
    {
      name: 'عروضي',
      protect: true,
      columns: [
        ...productColumns,
        {
          header: 'سعرك للوحدة (ج.م)',
          key: 'price',
          type: 'decimal',
          width: 16,
          input: true,
          validation: { decimal: { min: 0 }, title: 'السعر', prompt: 'اكتب سعر الوحدة بالجنيه. سيبها فاضية لو مش بتبيع المنتج ده.', error: 'السعر لازم يكون رقم أكبر من صفر.' }
        },
        {
          header: 'الفئة',
          key: 'classType',
          width: 9,
          input: true,
          validation: { list: ['A', 'B', 'C'], title: 'الفئة', prompt: 'A أعلى جودة، C اقتصادي. لو سبتها فاضية هتبقى A.', error: 'اختار A أو B أو C من القايمة.' }
        },
        {
          header: 'الرصيد في المخزن',
          key: 'stock',
          type: 'decimal',
          width: 16,
          input: true,
          validation: { decimal: { min: 0 }, title: 'الرصيد', prompt: 'الكمية اللي عندك في المخزن بنفس وحدة المنتج. العرض الجديد مش هيظهر للمقاولين من غير رصيد.', error: 'الرصيد لازم يكون رقم صفر أو أكبر.' }
        },
        { header: 'المواصفات / الماركة', key: 'material', width: 28, input: true },
        { header: 'ملاحظات للمقاول', key: 'description', width: 28, input: true },
        codeColumn
      ],
      rows: items
    },
    howTo([
      '١. كل منتجات وصلة موجودة في ورقة «عروضي». متقدرش تكتب منتج من عندك، ومتقدرش تغيّر اسم المنتج أو وحدته.',
      '٢. اكتب سعرك قدام المنتجات اللي بتبيعها بس، في الخانات الصفرا. المنتج اللي سعره فاضي مش هيتضاف.',
      '٣. الفئة: A أعلى جودة، B متوسط، C اقتصادي. لو سبتها فاضية هتتحسب A.',
      '٤. المواصفات / الماركة: زي «حديد عز» أو «أسمنت السويدي». لو فاضية هنكتب اسم المنتج.',
      '٥. تقدر تفلتر بالقسم من السهم اللي في أول سطر عشان توصل لمنتجاتك بسرعة.',
      '٦. احفظ الملف وارفعه من صفحة «عروضي» في وصلة. هتشوف ملخص قبل ما يتبعت.',
      '٧. العروض الجديدة بتتراجع من الإدارة قبل ما تظهر للمقاولين.',
      '٨. لو عندك عرض قديم على نفس المنتج ونفس الفئة، السعر الجديد بيتبعت طلب تغيير سعر للإدارة، والعرض يفضل شغال بسعره القديم لحد الموافقة.',
      '٩. الرصيد في المخزن: الكمية اللي عندك بنفس وحدة المنتج. العرض الجديد من غير رصيد مش هيظهر للمقاولين لحد ما تكتب رصيده. الرصيد بيقل لوحده لما الطلبات تتسلم.'
    ])
  ]);
}

export function contractorTemplate(items) {
  return xlsxBlob([
    {
      name: 'المقايسة',
      protect: true,
      columns: [
        ...productColumns,
        {
          header: 'الكمية',
          key: 'quantity',
          type: 'decimal',
          width: 12,
          input: true,
          validation: { decimal: { min: 0 }, title: 'الكمية', prompt: 'اكتب الكمية بنفس الوحدة اللي جنبها. سيبها فاضية لو مش محتاج المنتج.', error: 'الكمية لازم تكون رقم أكبر من صفر.' }
        },
        { header: 'ملاحظات', key: 'note', width: 30, input: true },
        codeColumn
      ],
      rows: items
    },
    howTo([
      '١. كل منتجات وصلة موجودة في ورقة «المقايسة». متقدرش تكتب بند من عندك، ومتقدرش تغيّر اسم المنتج أو وحدته.',
      '٢. اكتب الكمية قدام المنتجات اللي محتاجها بس، في الخانات الصفرا، وبنفس الوحدة اللي جنبها.',
      '٣. المنتج اللي كميته فاضية مش هيدخل في المقايسة.',
      '٤. تقدر تفلتر بالقسم من السهم اللي في أول سطر عشان توصل للبنود بسرعة.',
      '٥. احفظ الملف وارفعه من صفحة «المقايسة» في وصلة، وهي تجيبلك الأسعار من الموردين.',
      '٦. لو منتج محتاجه مش موجود في الملف، يبقى لسه مش في كتالوج وصلة. كلّم الإدارة يضيفوه.'
    ])
  ]);
}

const toNumber = (v) => {
  const t = String(v ?? '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/[,،٬\s]/g, '')
    .replace(/(ج\.?م|جنيه|egp)$/i, '');
  if (!t) return NaN;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/**
 * Reads one of our templates. Returns null when the file isn't a Wasla
 * template (no code column), otherwise { header, rows: [{ row, id, cells }] }
 * where cells are keyed by header text.
 */
export async function readTemplate(file) {
  const rows = await readXlsxRows(file);
  const headerAt = rows.slice(0, 5).findIndex((r) => r.some((c) => clean(c) === CODE_HEADER));
  if (headerAt < 0) return null;
  const header = rows[headerAt].map(clean);
  const col = (name) => header.indexOf(name);
  const codeIdx = col(CODE_HEADER);
  const out = [];
  rows.slice(headerAt + 1).forEach((r, i) => {
    const id = clean(r[codeIdx]);
    if (!id) return;
    const cells = {};
    header.forEach((h, k) => {
      if (h) cells[h] = r[k] ?? '';
    });
    out.push({ row: headerAt + i + 2, id, cells, col });
  });
  return { header, rows: out };
}

/** Supplier file → offers to import, plus per-row problems. */
export function supplierRowsFromTemplate(sheet, catalog) {
  const byId = new Map(catalog.map((i) => [i.id, i]));
  const lines = [];
  const problems = [];
  const seen = new Set();
  sheet.rows.forEach(({ row, id, cells }) => {
    const rawPrice = clean(cells['سعرك للوحدة (ج.م)']);
    if (!rawPrice) return;
    const item = ID_RE.test(id) ? byId.get(id) : null;
    if (!item) {
      problems.push({ row, message: 'المنتج ده مش موجود في الكتالوج دلوقتي (يمكن اتشال). نزّل نموذج جديد.' });
      return;
    }
    const price = toNumber(rawPrice);
    if (!(price > 0) || price > 100000000) {
      problems.push({ row, name: item.name, message: `السعر «${rawPrice}» مش رقم صحيح.` });
      return;
    }
    const cls = clean(cells['الفئة']).toUpperCase().replace('أ', 'A').replace('ب', 'B').replace('ج', 'C') || 'A';
    if (!['A', 'B', 'C'].includes(cls)) {
      problems.push({ row, name: item.name, message: 'الفئة لازم تكون A أو B أو C.' });
      return;
    }
    const key = `${item.id}:${cls}`;
    if (seen.has(key)) {
      problems.push({ row, name: item.name, message: `المنتج ده متكرر بنفس الفئة ${cls}. خدنا أول سطر بس.` });
      return;
    }
    seen.add(key);
    const material = clean(cells['المواصفات / الماركة']).slice(0, 200);
    const rawStock = clean(cells['الرصيد في المخزن']);
    const stock = rawStock ? toNumber(rawStock) : undefined;
    if (rawStock && !(stock >= 0)) {
      problems.push({ row, name: item.name, message: `الرصيد «${rawStock}» مش رقم صحيح.` });
      return;
    }
    lines.push({
      masterItemId: item.id,
      name: item.name,
      unit: item.defaultUnit,
      categoryName: item.categoryName,
      classType: cls,
      price: Math.round(price * 100) / 100,
      material: material.length >= 2 ? material : '',
      description: clean(cells['ملاحظات للمقاول']).slice(0, 500),
      ...(stock !== undefined ? { stock } : {})
    });
  });
  return { lines, problems };
}

/** Contractor file → BOQ lines already matched to the catalog. */
export function boqLinesFromTemplate(sheet, catalog) {
  const byId = new Map(catalog.map((i) => [i.id, i]));
  const lines = [];
  const problems = [];
  sheet.rows.forEach(({ row, id, cells }) => {
    const rawQty = clean(cells['الكمية']);
    if (!rawQty) return;
    const item = ID_RE.test(id) ? byId.get(id) : null;
    if (!item) {
      problems.push({ row, message: 'المنتج ده مش موجود في الكتالوج دلوقتي. نزّل نموذج جديد.' });
      return;
    }
    const quantity = toNumber(rawQty);
    if (!(quantity > 0) || quantity > 1000000) {
      problems.push({ row, name: item.name, message: `الكمية «${rawQty}» مش رقم صحيح.` });
      return;
    }
    const match = { id: item.id, name: item.name, unit: item.defaultUnit, categoryName: item.categoryName };
    lines.push({
      index: lines.length,
      text: item.name,
      quantity: Math.round(quantity * 1000) / 1000,
      unit: item.defaultUnit,
      note: clean(cells['ملاحظات']).slice(0, 200),
      confidence: 'exact',
      match,
      alternatives: [],
      chosen: item.id
    });
  });
  return { lines, problems };
}
