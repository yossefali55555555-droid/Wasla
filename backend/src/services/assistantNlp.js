// Rule-based Arabic understanding for the Wasla assistant (no AI, no cost).
// Pure functions only, so they are easy to unit-test.

const DIACRITICS = /[ً-ٰٟـ]/g;
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Normalises Egyptian/MSA spelling variants so matching is forgiving. */
export function normalizeArabic(input) {
  return String(input || '')
    .toLowerCase()
    .replace(DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/[^\p{L}\p{N}.\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const PREFIXES = ['وال', 'بال', 'كال', 'فال', 'لل', 'ال'];

/** Very light stemmer: strips the definite article and common prefixes/plurals. */
export function stem(token) {
  let t = token;
  for (const p of PREFIXES) {
    if (t.startsWith(p) && t.length - p.length >= 2) {
      t = t.slice(p.length);
      break;
    }
  }
  if (t.length > 4 && t.startsWith('و') && !/^\d/.test(t)) t = t.slice(1);
  if (t.length > 4 && t.endsWith('ات')) t = t.slice(0, -2);
  return t;
}

export const STOPWORDS = new Set(
  [
    'عايز', 'عاوز', 'عايزه', 'محتاج', 'محتاجه', 'ابغي', 'اريد', 'ممكن', 'لو', 'سمحت', 'فضلك', 'فين', 'في', 'من', 'علي', 'على',
    'عن', 'مع', 'ده', 'دي', 'دا', 'الي', 'اللي', 'ايه', 'هو', 'هي', 'انا', 'عندي', 'بكام', 'كام', 'سعر', 'اسعار', 'ارخص',
    'اقل', 'احسن', 'افضل', 'قارن', 'قارنلي', 'مقارنه', 'عرض', 'عروض', 'منتج', 'منتجات', 'اشتري', 'اجيب', 'جبلي', 'هات',
    'وريني', 'ورني', 'شوف', 'يا', 'لي', 'ليا', 'بتاع', 'بتاعه', 'نوع', 'انواع', 'عند', 'كل', 'او', 'و', 'اي', 'حاجه',
    'دلوقتي', 'النهارده', 'مساعد', 'وصله', 'شغل', 'شغلي', 'تاني', 'كمان', 'برضه', 'طيب', 'تمام', 'بس', 'الله'
  ].map(normalizeArabic)
);

export function tokenize(text) {
  return normalizeArabic(text)
    .split(' ')
    .filter(Boolean)
    .map(stem)
    .filter((t) => t.length > 1 || /\d/.test(t));
}

export function contentTokens(text) {
  return tokenize(text).filter((t) => !STOPWORDS.has(t));
}

// Multi-word phrases match as substrings; single words must match a whole word.
const has = (text, words) => {
  const tokens = new Set(text.split(' '));
  return words.some((w) => {
    const nw = normalizeArabic(w);
    return nw.includes(' ') ? text.includes(nw) : tokens.has(nw) || tokens.has(`ال${nw}`) || tokens.has(`و${nw}`);
  });
};

// ── Intent vocabularies ───────────────────────────────────────────
const GREETINGS = ['اهلا', 'السلام', 'سلام عليكم', 'هاي', 'هلو', 'صباح', 'مساء', 'ازيك', 'ازايك', 'hello', 'hi'];
const MENU = ['تعمل ايه', 'بتعمل ايه', 'تقدر تعمل', 'ساعدني', 'مساعده', 'القايمه', 'القائمه', 'ابدا', 'help'];
const QUESTION = ['ازاي', 'كيف', 'يعني ايه', 'ايه هو', 'ايه هي', 'امتي', 'ليه', 'هل', 'اعمل ايه', 'المفروض'];
const ORDERS = ['طلبي', 'طلباتي', 'اوردر', 'الاوردر', 'طلبات', 'وصل فين', 'حاله الطلب', 'حالة الطلب', 'التسليم امتي', 'هيوصل امتي', 'الشحنه'];
const SUPPLIER_NEW = ['طلبات جديده', 'طلبات مستنيه', 'مستني ردي', 'طلب جديد'];
const PRICE_POSITION = ['سعري', 'اسعاري', 'السوق', 'المنافسين', 'منافس', 'تنافسي'];

export const FAQ_TOPICS = [
  { id: 'activation', words: ['تفعيل', 'يتفعل', 'اتفعل', 'المراجعه', 'مراجعه', 'حسابي معلق', 'pending'] },
  { id: 'delivery', words: ['استلام', 'استلم', 'اتسلم', 'توقيع', 'يوقع', 'السواق', 'امضي', 'امضاء'] },
  { id: 'shortage', words: ['عجز', 'ناقص', 'نقص', 'اقل من المطلوب', 'كميه اقل'] },
  { id: 'payment', words: ['دفع', 'ادفع', 'فودافون', 'انستاباي', 'انستا باي', 'تحويل', 'حساب بنكي', 'كاش'] },
  { id: 'invoice', words: ['فاتوره', 'الفاتوره', 'الحساب النهائي', 'الاجمالي'] },
  { id: 'addOffer', words: ['اضيف عرض', 'عرض جديد', 'ارفع منتج', 'اعرض منتجاتي', 'اضيف منتج', 'ازاي اعرض', 'ابيع'] },
  { id: 'missingProduct', words: ['مش لاقي منتج', 'منتج مش موجود', 'مش موجود في الكتالوج', 'اضافه منتج للكتالوج'] },
  { id: 'nearest', words: ['الاقرب', 'قريب', 'مسافه', 'لوكيشن', 'موقعي', 'الخريطه'] },
  { id: 'cancel', words: ['الغي', 'الغاء', 'كنسل', 'ارفض', 'رفض'] },
  { id: 'classes', words: ['فئه', 'الفئات', 'class', 'الفرق بين a', 'جوده'] },
  { id: 'order', words: ['اطلب', 'اعمل طلب', 'طريقه الطلب', 'اشتري ازاي'] },
  { id: 'confirmOrder', words: ['اكد الطلب', 'تاكيد الطلب', 'ميعاد التسليم', 'احدد الميعاد'] },
  { id: 'app', words: ['تطبيق', 'ابلكيشن', 'application', 'انزل', 'نزل', 'الموبايل'] },
  { id: 'support', words: ['الاداره', 'اكلم', 'دعم', 'شكوي', 'مشكله'] }
];

// Work types → catalog keywords (matched against master item names).
export const BUNDLES = [
  { id: 'bathroom', title: 'تشطيب حمام', words: ['حمام', 'دوره مياه', 'تواليت'], items: ['سيفون', 'خلاط', 'حوض', 'مرحاض', 'محبس', 'جريلا', 'هاند شاور', 'بيبه', 'سيراميك حوائط', 'سيراميك ارضيات', 'خزان دفن', 'مبوله'] },
  { id: 'kitchen', title: 'تجهيز مطبخ', words: ['مطبخ'], items: ['دولاب مطبخ', 'خلاط', 'حوض', 'حنفيه', 'سيراميك حوائط', 'رخام'] },
  { id: 'electric', title: 'تأسيس كهرباء', words: ['كهربا', 'كهرباء', 'تاسيس كهرب', 'اناره', 'نور'], items: ['سلك', 'كابل', 'مفتاح', 'بريزه', 'لوحه', 'قاطع', 'علبه', 'خرطوم مصطفي', 'خرطوم فلكسبل', 'بواط', 'سبوت'] },
  { id: 'plumbing', title: 'تأسيس سباكة', words: ['سباكه', 'مواسير', 'تاسيس صحي', 'صحي'], items: ['مواسير', 'ماسوره', 'كوع', 'تي ', 'جلبه', 'محبس', 'مشترك', 'طبه', 'قفيز', 'بكره تفلون'] },
  { id: 'carpentry', title: 'نجارة', words: ['نجاره', 'خشب', 'ابواب', 'شبابيك'], items: ['خشب', 'باب', 'شباك', 'باركيه', 'مسمار', 'دولاب'] },
  { id: 'painting', title: 'دهانات ونقاشة', words: ['دهان', 'نقاشه', 'بويه', 'محاره ودهان'], items: ['دهان', 'معجون', 'اسبري', 'فرشاه'] },
  { id: 'masonry', title: 'مباني ومحارة', words: ['مباني', 'محاره', 'بياض', 'طوب', 'حيطه', 'حيطان'], items: ['اسمنت', 'طوب', 'زلط', 'رمل'] },
  { id: 'concrete', title: 'خرسانة وصب', words: ['خرسانه', 'صب', 'اساسات', 'سقف', 'عمود', 'اعمده', 'قواعد'], items: ['اسمنت', 'زلط', 'حديد تسليح', 'سلك ربط', 'خرسانه', 'خشب', 'شبك حديد'] },
  { id: 'insulation', title: 'عزل', words: ['عزل', 'رطوبه', 'تسريب'], items: ['عازل', 'مواد عزل', 'سيليكون', 'جرزن'] },
  { id: 'finishing', title: 'تشطيبات', words: ['تشطيب', 'تشطيبات', 'ارضيات', 'سيراميك', 'بلاط'], items: ['سيراميك', 'رخام', 'جروات', 'باركيه', 'معجون', 'دهان'] }
];

/**
 * Decides what the user wants.
 * Returns { intent, topic?, bundle? } where intent ∈
 *   greeting | menu | faq | supplierNew | pricePosition | orders | bundle | search | unknown
 */
export function detectIntent(text, role) {
  const n = normalizeArabic(text);
  if (!n) return { intent: 'menu' };

  const words = n.split(' ');
  if (words.length <= 4 && has(n, GREETINGS)) return { intent: 'greeting' };
  if (has(n, MENU) && words.length <= 6) return { intent: 'menu' };

  const isQuestion = has(n, QUESTION);
  const topic = FAQ_TOPICS.find((t) => has(n, t.words));

  if (role === 'supplier' && has(n, SUPPLIER_NEW)) return { intent: 'supplierNew' };
  if (role === 'supplier' && has(n, PRICE_POSITION)) return { intent: 'pricePosition' };

  if (topic && (isQuestion || words.length <= 3)) return { intent: 'faq', topic: topic.id };

  if (has(n, ORDERS) && !isQuestion) return { intent: 'orders' };

  const bundle = BUNDLES.find((b) => has(n, b.words));
  if (bundle && /(حمام|مطبخ|تاسيس|تشطيب|شقه|محتاج ايه|هحتاج|اعمل|ببني|بشطب|بعمل)/.test(n)) {
    return { intent: 'bundle', bundle: bundle.id };
  }

  if (contentTokens(text).length > 0) return { intent: 'search' };
  if (topic) return { intent: 'faq', topic: topic.id };
  if (bundle) return { intent: 'bundle', bundle: bundle.id };
  return { intent: 'unknown' };
}

/**
 * Ranks catalog items against a free-text query.
 * items: [{ id, name, categoryName }]. Returns matches sorted by score.
 */
export function scoreItems(items, query) {
  const qTokens = contentTokens(query);
  if (qTokens.length === 0) return [];
  const qNumbers = qTokens.filter((t) => /\d/.test(t));
  const qWords = qTokens.filter((t) => !/\d/.test(t));

  const scored = items.map((item) => {
    const name = normalizeArabic(item.name);
    const nameTokens = tokenize(item.name);
    const cat = normalizeArabic(item.categoryName || '');
    let score = 0;
    for (const q of qWords) {
      if (nameTokens.includes(q)) score += 4;
      else if (q.length >= 3 && name.includes(q)) score += 3;
      else if (q.length >= 3 && nameTokens.some((t) => t.length >= 3 && (t.startsWith(q) || q.startsWith(t)))) score += 2;
      if (q.length >= 3 && cat.includes(q)) score += 1;
    }
    if (score > 0) {
      for (const num of qNumbers) {
        if (name.split(/[^\d.]+/).includes(num) || name.includes(num)) score += 3;
        else score -= 2;
      }
    }
    return { item, score };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length)
    .map((s) => s.item);
}

/** Catalog items that belong to a work bundle (by keyword in the item name). */
export function itemsForBundle(items, bundleId) {
  const bundle = BUNDLES.find((b) => b.id === bundleId);
  if (!bundle) return [];
  const picked = [];
  for (const keyword of bundle.items) {
    const k = normalizeArabic(keyword);
    const match = items.filter((item) => normalizeArabic(item.name).includes(k) && !picked.includes(item));
    picked.push(...match.slice(0, 2));
  }
  return picked;
}
