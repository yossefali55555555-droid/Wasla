// Master catalog seeded into a fresh database. Suppliers can only create offers
// for items that exist here (or that an admin adds later).
export const SEED_CATALOG = [
  {
    name: 'سباكة',
    icon: '🚰',
    items: [
      { name: 'خلاط مياه حراري', unit: 'قطعة' },
      { name: 'ماسورة PVC 4 بوصة', unit: 'متر' },
      { name: 'صنبور مياه', unit: 'قطعة' },
      { name: 'سيفون تواليت', unit: 'قطعة' },
      { name: 'مواسير نحاس', unit: 'متر' }
    ]
  },
  {
    name: 'نجارة',
    icon: '🪚',
    items: [
      { name: 'باب خشب داخلي', unit: 'قطعة' },
      { name: 'شباك خشب', unit: 'قطعة' },
      { name: 'دولاب مطبخ', unit: 'متر طولي' },
      { name: 'أرضية باركيه', unit: 'متر مربع' }
    ]
  },
  {
    name: 'كهرباء',
    icon: '⚡',
    items: [
      { name: 'كابل كهرباء 2.5 مم', unit: 'متر' },
      { name: 'لوحة توزيع كهرباء', unit: 'قطعة' },
      { name: 'مفتاح إنارة', unit: 'قطعة' },
      { name: 'بريزة كهرباء', unit: 'قطعة' }
    ]
  },
  {
    name: 'حديد وتسليح',
    icon: '🏗️',
    items: [
      { name: 'حديد تسليح 12 مم', unit: 'طن' },
      { name: 'حديد تسليح 16 مم', unit: 'طن' },
      { name: 'شبك حديد', unit: 'متر مربع' }
    ]
  },
  {
    name: 'دهانات',
    icon: '🎨',
    items: [
      { name: 'دهان بلاستيك', unit: 'لتر' },
      { name: 'معجون حوائط', unit: 'كيس' },
      { name: 'دهان زيتي', unit: 'لتر' }
    ]
  },
  {
    name: 'تشطيبات وسيراميك',
    icon: '🧱',
    items: [
      { name: 'سيراميك أرضيات', unit: 'متر مربع' },
      { name: 'سيراميك حوائط', unit: 'متر مربع' },
      { name: 'رخام', unit: 'متر مربع' }
    ]
  }
];
