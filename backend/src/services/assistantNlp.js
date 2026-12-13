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
    return nw.includes(' ') ? text.includes(nw) : [nw, `ال${nw}`, `و${nw}`, `ب${nw}`, `بال${nw}`, `لل${nw}`].some((v) => tokens.has(v));
  });
};

// ── Intent vocabularies ───────────────────────────────────────────
const GREETINGS = ['اهلا', 'السلام', 'سلام عليكم', 'هاي', 'هلو', 'صباح', 'مساء', 'ازيك', 'ازايك', 'hello', 'hi'];
const MENU = ['تعمل ايه', 'بتعمل ايه', 'تقدر تعمل', 'ساعدني', 'مساعده', 'القايمه', 'القائمه', 'ابدا', 'help'];
const QUESTION = ['ازاي', 'كيف', 'يعني ايه', 'ايه هو', 'ايه هي', 'امتي', 'ليه', 'هل', 'اعمل ايه', 'المفروض', 'مين', 'اعرف'];
const ORDERS = ['طلبي', 'طلباتي', 'اوردر', 'الاوردر', 'طلبات', 'وصل فين', 'حاله الطلب', 'حالة الطلب', 'التسليم امتي', 'هيوصل امتي', 'الشحنه'];
const SUPPLIER_NEW = ['طلبات جديده', 'طلبات مستنيه', 'مستني ردي', 'طلب جديد'];
const PRICE_POSITION = ['سعري', 'اسعاري', 'السوق', 'المنافسين', 'منافس', 'تنافسي'];

export const FAQ_TOPICS = [
  { id: 'password', words: ['نسيت كلمه السر', 'غير كلمه السر', 'اغير الباسورد', 'نسيت الباسورد', 'نسيت الباسوورد', 'كلمه السر', 'باسورد', 'الباسورد', 'مش عارف ادخل', 'مش قادر ادخل'] },
  { id: 'register', words: ['اسجل', 'تسجيل', 'اعمل حساب', 'حساب جديد', 'اشترك'] },
  { id: 'editProfile', words: ['اغير رقمي', 'اغير بياناتي', 'اغير عنواني', 'اعدل بياناتي', 'اعدل حسابي', 'تعديل البيانات', 'رقم الموبايل', 'اغير الايميل'] },
  { id: 'changeLocation', words: ['اغير موقعي', 'اغير مكاني', 'اغير مكان النشاط', 'عنوان التسليم', 'مكان التسليم'] },
  { id: 'offerHidden', words: ['عرضي مش ظاهر', 'عرضي مش باين', 'العرض مش ظاهر', 'عرضي اترفض', 'ليه عرضي', 'العرض اترفض', 'مستني الموافقه'] },
  { id: 'editOffer', words: ['اغير السعر', 'اعدل السعر', 'اعدل العرض', 'تعديل العرض', 'اوقف العرض', 'اوقف عرض', 'امسح عرض', 'امسح العرض', 'احذف عرض'] },
  { id: 'editOrder', words: ['اعدل الطلب', 'اغير الكميه', 'تعديل الطلب', 'زود الكميه', 'اقلل الكميه'] },
  { id: 'returns', words: ['مرتجع', 'ارجاع', 'ارجع البضاعه', 'بضاعه بايظه', 'بضاعه تالفه', 'مكسور', 'مكسوره', 'تالف', 'تالفه', 'بايظ', 'بايظه', 'باظت', 'مش مطابق', 'مضروب', 'مضروبه'] },
  { id: 'late', words: ['اتاخر', 'اتأخر', 'متاخر', 'مجاش', 'ماجاش', 'لسه موصلش', 'التاخير', 'السواق مجاش'] },
  { id: 'deliveryTime', words: ['بياخد قد ايه', 'يوصل امتي', 'هيوصل امتي', 'مده التسليم', 'وقت التسليم', 'بيوصل في'] },
  { id: 'contactOther', words: ['رساله', 'رسايل', 'الرسايل', 'شات', 'اكلم', 'اكتب للمورد', 'اكتب للمقاول', 'رقم المورد', 'اكلم المورد', 'اتواصل مع المورد', 'رقم المقاول', 'اكلم المقاول', 'اتواصل مع المقاول'] },
  { id: 'minimum', words: ['اقل كميه', 'حد ادني', 'الحد الادني', 'كميه صغيره', 'قطعه واحده'] },
  { id: 'fees', words: ['عموله', 'العموله', 'رسوم', 'الاشتراك', 'مجاني', 'ببلاش', 'بفلوس', 'تكلفه الموقع'] },
  { id: 'trust', words: ['موثوق', 'مضمون', 'نصب', 'امان', 'ضمان', 'اضمن', 'اثق'] },
  { id: 'photo', words: ['صوره البضاعه', 'اصور', 'الصوره', 'صوره'] },
  { id: 'units', words: ['الوحده', 'وحده القياس', 'بالمتر', 'بالطن', 'بالقطعه', 'بالكيلو', 'بالمتر المربع'] },
  { id: 'comparison', words: ['المقارنه', 'تحليل الاسعار', 'افضل قيمه', 'احسن قيمه', 'الاغلي', 'متوسط السعر'] },
  { id: 'notifications', words: ['اشعار', 'اشعارات', 'الاشعارات', 'الجرس', 'تنبيه', 'تنبيهات'] },
  { id: 'darkMode', words: ['الوضع الغامق', 'الوضع الليلي', 'دارك', 'dark', 'الخلفيه السودا', 'الالوان'] },
  { id: 'privacy', words: ['بياناتي', 'الخصوصيه', 'مين بيشوف', 'رقمي هيظهر', 'بيانات الدفع بتاعتي'] },
  { id: 'about', words: ['يعني ايه وصله', 'الموقع ده ايه', 'وصله ايه', 'بتعملوا ايه', 'فكره الموقع', 'عن وصله'] },
  { id: 'activation', words: ['تفعيل', 'يتفعل', 'اتفعل', 'المراجعه', 'مراجعه', 'حسابي معلق', 'pending'] },
  { id: 'delivery', words: ['استلام', 'استلم', 'اتسلم', 'توقيع', 'يوقع', 'السواق', 'امضي', 'امضاء'] },
  { id: 'shortage', words: ['عجز', 'ناقص', 'نقص', 'اقل من المطلوب', 'كميه اقل'] },
  { id: 'payment', words: ['دفع', 'ادفع', 'فودافون', 'انستاباي', 'انستا باي', 'تحويل', 'حساب بنكي', 'كاش'] },
  { id: 'rating', words: ['تقييم', 'التقييم', 'نجوم', 'النجوم', 'نجمه', 'مورد جديد', 'الاعلي تقييما'] },
  { id: 'invoice', words: ['فاتوره', 'الفاتوره', 'الحساب النهائي', 'الاجمالي', 'pdf', 'بي دي اف'] },
  { id: 'addOffer', words: ['اضيف عرض', 'عرض جديد', 'ارفع منتج', 'اعرض منتجاتي', 'اضيف منتج', 'ازاي اعرض', 'ابيع'] },
  { id: 'missingProduct', words: ['مش لاقي منتج', 'منتج مش موجود', 'مش موجود في الكتالوج', 'اضافه منتج للكتالوج'] },
  { id: 'nearest', words: ['الاقرب', 'قريب', 'مسافه', 'لوكيشن', 'موقعي', 'الخريطه'] },
  { id: 'cancel', words: ['الغي', 'الغاء', 'كنسل', 'ارفض', 'رفض'] },
  { id: 'classes', words: ['فئه', 'الفئات', 'class', 'الفرق بين a', 'جوده'] },
  { id: 'order', words: ['اطلب', 'اعمل طلب', 'طريقه الطلب', 'اشتري ازاي', 'سله', 'السله', 'كذا منتج', 'اكتر من منتج'] },
  { id: 'confirmOrder', words: ['اكد الطلب', 'تاكيد الطلب', 'ميعاد التسليم', 'احدد الميعاد'] },
  { id: 'app', words: ['تطبيق', 'ابلكيشن', 'application', 'انزل', 'نزل', 'الموبايل'] },
  { id: 'transport', words: ['النقل', 'نقل', 'التوصيل بكام', 'سعر النقل', 'تمن النقل', 'العربيه بكام', 'النقله', 'مصاريف النقل'] },
  { id: 'stock', words: ['نفد', 'نفذ', 'خلص', 'المتاح', 'الرصيد', 'رصيد', 'المخزون', 'مخزون', 'ازود الرصيد'] },
  { id: 'tracking', words: ['اتابع', 'تتبع', 'متابعه', 'مكان السواق', 'الخريطه بتاعه السواق'] },
  { id: 'boq', words: ['مقايسه', 'المقايسه', 'boq', 'ارفع مقايسه', 'حصر كميات'] },
  { id: 'warehouses', words: ['مخزن', 'مخازن', 'المخزن', 'مخازني', 'اضيف مخزن'] },
  { id: 'pickDriver', words: ['اختار سواق', 'اغير السواق', 'ابعت لسواق'] },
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
  { id: 'tools', title: 'عِدد وأدوات الموقع', words: ['عده', 'العده', 'ادوات', 'معدات', 'عدد'], items: ['صاروخ', 'هيلتي', 'مطرقه', 'مسطرين', 'هزاز', 'بنط', 'متر', 'اجنه', 'اسطوانه صاروخ'] },
  { id: 'doors', title: 'أبواب وشبابيك', words: ['باب', 'ابواب', 'شباك', 'شبابيك'], items: ['باب', 'شباك', 'خشب', 'مسمار'] },
  { id: 'lighting', title: 'إنارة', words: ['اناره', 'سبوت', 'ليد', 'اضاءه'], items: ['سبوت', 'شريط ليد', 'مفتاح', 'ترانس', 'عود سبوت'] },
  { id: 'heater', title: 'تركيب سخان', words: ['سخان'], items: ['مفتاح سخان', 'طقم مسمار سخان', 'خلاط', 'محبس', 'خرطوم'] },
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
  const phraseHit = (list) => list.some((w) => normalizeArabic(w).includes(' ') && n.includes(normalizeArabic(w)));
  if (words.length <= 4 && has(n, GREETINGS)) return { intent: 'greeting' };
  if (has(n, MENU) && words.length <= 6) return { intent: 'menu' };

  const isQuestion = has(n, QUESTION);
  const topic = FAQ_TOPICS.find((t) => has(n, t.words));

  if (role === 'supplier' && has(n, SUPPLIER_NEW)) return { intent: 'supplierNew' };
  if (role === 'contractor' && /(السواق فين|العربيه فين|وصل فين|طلبي فين|الطلب فين|البضاعه فين)/.test(n)) return { intent: 'orders' };
  if (role === 'supplier' && has(n, PRICE_POSITION)) return { intent: 'pricePosition' };
  if (role === 'supplier' && /(قرب يخلص|ايه اللي خلص|اللي خلص|نفد|رصيدي|مخزوني|محتاج رصيد)/.test(n) && !/(ازاي|ازود)/.test(n)) return { intent: 'stockStatus' };

  if (topic && (isQuestion || words.length <= 3 || phraseHit(topic.words))) return { intent: 'faq', topic: topic.id };

  if (has(n, ORDERS) && !isQuestion) return { intent: 'orders' };

  const bundle = BUNDLES.find((b) => has(n, b.words));
  if (bundle && /(حمام|مطبخ|تاسيس|تشطيب|شقه|محتاج ايه|هحتاج|اعمل|ببني|بشطب|بعمل|هركب|تركيب|بركب|اركب|ابني|اجهز|بجهز|للموقع|للشغل)/.test(n)) {
    return { intent: 'bundle', bundle: bundle.id };
  }

  if (contentTokens(text).length > 0) return { intent: 'search', bundle: bundle ? bundle.id : undefined, topic: topic ? topic.id : undefined };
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
