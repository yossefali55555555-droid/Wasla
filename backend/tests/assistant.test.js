import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectIntent, scoreItems, itemsForBundle, normalizeArabic } from '../src/services/assistantNlp.js';

const items = [
  'حديد تسليح 12 مم', 'حديد تسليح 16 مم', 'شبك حديد', 'سيفون تواليت', 'خلاط مياه حراري', 'خلاط حوض كروم قصير',
  'اسمنت 42.5', 'سلك 2 ملم السويدي', 'سلك 3 ملم السويدي', 'سلك ربط', 'مفتاح إنارة', 'بريزة كهرباء', 'سيراميك حوائط',
  'حوض فوق الرخام 60 سم', 'مرحاض معلق سبيس بالسيديني عادي ابيض'
].map((name, i) => ({ id: String(i), name, categoryName: '' }));

test('normalizes Arabic spelling variants and digits', () => {
  assert.equal(normalizeArabic('إنارة'), 'اناره');
  assert.equal(normalizeArabic('حديد ١٦ مم'), 'حديد 16 مم');
  assert.equal(normalizeArabic('مُسْتَشْفَى'), 'مستشفي');
});

test('detects intents from everyday Egyptian phrasing', () => {
  const cases = [
    ['السلام عليكم', 'contractor', 'greeting'],
    ['تعمل ايه؟', 'contractor', 'menu'],
    ['عايز اطلب حديد 16', 'contractor', 'search'],
    ['طلبي وصل فين', 'contractor', 'orders'],
    ['ازاي اطلب؟', 'contractor', 'faq'],
    ['يعني ايه عجز', 'contractor', 'faq'],
    ['ببني حمام محتاج ايه', 'contractor', 'bundle'],
    ['سعري فين من السوق', 'supplier', 'pricePosition'],
    ['طلبات جديدة', 'supplier', 'supplierNew'],
    ['نسيت كلمة السر', 'contractor', 'faq'],
    ['البضاعة وصلت بايظة', 'contractor', 'faq'],
    ['الموقع بعمولة؟', 'contractor', 'faq'],
    ['مين بيشوف رقم الدفع بتاعي؟', 'supplier', 'faq'],
    ['عرضي مش ظاهر ليه؟', 'supplier', 'faq'],
    ['عايز اركب سخان', 'contractor', 'bundle'],
    ['محتاج عدة للموقع', 'contractor', 'bundle']
  ];
  for (const [text, role, intent] of cases) {
    assert.equal(detectIntent(text, role).intent, intent, text);
  }
});

test('ranks catalog items by the words and numbers in the question', () => {
  assert.equal(scoreItems(items, 'عايز حديد 16')[0].name, 'حديد تسليح 16 مم');
  assert.equal(scoreItems(items, 'محتاج سلك 3 ملم')[0].name, 'سلك 3 ملم السويدي');
  assert.equal(scoreItems(items, 'اخبار الكورة ايه').length, 0);
});

test('builds a bathroom list from the catalog', () => {
  const names = itemsForBundle(items, 'bathroom').map((i) => i.name);
  assert.ok(names.includes('سيفون تواليت'));
  assert.ok(names.includes('مرحاض معلق سبيس بالسيديني عادي ابيض'));
  assert.ok(!names.includes('حديد تسليح 16 مم'));
});
