import { z } from 'zod';
import mongoose from 'mongoose';

const trimmed = (min, max, minMessage, maxMessage) =>
  z
    .string({ required_error: minMessage, invalid_type_error: minMessage })
    .trim()
    .min(min, minMessage)
    .max(max, maxMessage);

const optionalText = (max, message) =>
  z
    .string({ invalid_type_error: message })
    .trim()
    .max(max, message)
    .optional()
    .default('');

export const objectId = (message = 'المعرّف مش صحيح.') =>
  z.string({ required_error: message }).refine((value) => mongoose.isValidObjectId(value), message);

// Egyptian phone numbers: mobile (01xxxxxxxxx) or landline with area code. Digits only after cleanup.
const phone = z
  .string({ required_error: 'رقم الموبايل مطلوب.' })
  .trim()
  .transform((value) => value.replace(/[\s-]/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))))
  .refine((value) => /^\+?\d{8,15}$/.test(value), 'رقم الموبايل مش صحيح.');

const email = z
  .string({ required_error: 'الإيميل مطلوب.' })
  .trim()
  .toLowerCase()
  .max(160, 'الإيميل طويل زيادة.')
  .email('الإيميل مش صحيح.');

const password = z
  .string({ required_error: 'كلمة السر مطلوبة.' })
  .min(8, 'كلمة السر لازم تكون 8 حروف على الأقل.')
  .max(128, 'كلمة السر طويلة زيادة.')
  .refine((value) => /[A-Za-z؀-ۿ]/.test(value) && /\d/.test(value), 'كلمة السر لازم يكون فيها حروف وأرقام.');

export const latLng = z.object(
  {
    lat: z.coerce
      .number({ invalid_type_error: 'خط العرض مش صحيح.' })
      .min(-90, 'خط العرض مش صحيح.')
      .max(90, 'خط العرض مش صحيح.'),
    lng: z.coerce
      .number({ invalid_type_error: 'خط الطول مش صحيح.' })
      .min(-180, 'خط الطول مش صحيح.')
      .max(180, 'خط الطول مش صحيح.')
  },
  { required_error: 'لازم تحدد الموقع على الخريطة.', invalid_type_error: 'لازم تحدد الموقع على الخريطة.' }
);

const vehicleType = z.enum(['ربع نقل', 'نص نقل', 'نقل جامبو', 'تريلا', 'قلاب', 'تروسيكل', 'تاني'], {
  errorMap: () => ({ message: 'اختار نوع العربية.' })
});
const capacityTons = z
  .union([z.number(), z.string()])
  .transform((v) => (v === '' ? undefined : Number(v)))
  .refine((v) => v === undefined || (Number.isFinite(v) && v > 0 && v <= 100), 'الحمولة لازم تكون رقم من ١ لـ ١٠٠ طن.');

export const adminDriverSchema = z.object({
  name: trimmed(2, 100, 'الاسم لازم يكون حرفين على الأقل.', 'الاسم طويل زيادة.'),
  phone,
  email,
  vehicleType,
  plate: optionalText(20, 'رقم العربية طويل زيادة.'),
  capacityTons: capacityTons.optional(),
  address: optionalText(300, 'العنوان طويل زيادة.')
});

export const registerSchema = z
  .object({
    role: z.enum(['contractor', 'supplier', 'driver', 'customer'], { errorMap: () => ({ message: 'اختار نوع الحساب.' }) }),
    name: trimmed(2, 100, 'الاسم لازم يكون حرفين على الأقل.', 'الاسم طويل زيادة.'),
    company: optionalText(150, 'اسم الشركة طويل زيادة.'),
    phone,
    email,
    password,
    address: optionalText(300, 'العنوان طويل زيادة.'),
    location: latLng.optional().nullable(),
    paymentNumber: optionalText(60, 'رقم الدفع طويل زيادة.'),
    accountNumber: optionalText(60, 'رقم الحساب البنكي طويل زيادة.'),
    vehicleType: vehicleType.optional(),
    plate: optionalText(20, 'رقم العربية طويل زيادة.'),
    capacityTons: capacityTons.optional(),
    // Invite code from a ?ref= link (ignored if unknown).
    ref: z
      .string()
      .trim()
      .max(20)
      .optional()
      .transform((v) => (v ? v.toUpperCase() : undefined))
  })
  .superRefine((data, ctx) => {
    if (data.role === 'driver' && !data.vehicleType) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['vehicleType'], message: 'اختار نوع العربية.' });
    }
    if (data.role === 'supplier') {
      if (!data.location) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['location'], message: 'المورد لازم يحدد مكان نشاطه على الخريطة.' });
      }
      if (!data.paymentNumber || data.paymentNumber.length < 6) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['paymentNumber'],
          message: 'رقم الدفع (فودافون كاش / إنستاباي) مطلوب للمورد.'
        });
      }
    }
  });

export const loginSchema = z.object({
  email,
  password: z.string({ required_error: 'كلمة السر مطلوبة.' }).min(1, 'كلمة السر مطلوبة.').max(128)
});

const money0 = (max, msg) =>
  z.coerce
    .number({ invalid_type_error: 'لازم يكون رقم.' })
    .min(0, 'مينفعش يكون بالسالب.')
    .max(max, msg)
    .transform((v) => Math.round(v * 100) / 100);

// Supplier transport terms: fixed per order + optional per km, and usual lead time.
// Supplier's usual lead time. Transport itself is priced by Wasla.
export const deliveryTermsSchema = z.object({
  days: z.coerce.number({ invalid_type_error: 'اختار ميعاد التسليم.' }).int().min(0).max(30)
});

const rateNumber = (max) => z.coerce.number({ invalid_type_error: 'لازم يكون رقم.' }).min(0, 'مينفعش بالسالب.').max(max, 'الرقم كبير زيادة.');
export const transportRatesSchema = z.object({
  roadFactor: z.coerce.number().min(1, 'أقل حاجة ١.').max(3, 'أكبر حاجة ٣.'),
  vehicles: z
    .array(
      z.object({
        type: vehicleType,
        maxTons: z.coerce.number().positive('الحمولة لازم أكبر من صفر.').max(100),
        base: rateNumber(100000),
        perKm: rateNumber(10000),
        min: rateNumber(100000),
        bulkOnly: z.boolean().optional().default(false)
      })
    )
    .min(1, 'لازم عربية واحدة على الأقل.')
    .max(12)
});

export const transportQuoteSchema = z.object({
  items: z.array(z.object({ offerId: objectId('العرض مش صحيح.'), quantity: z.coerce.number().positive().max(1000000) })).min(1).max(60),
  location: latLng
});

export const profileSchema = z.object({
  name: trimmed(2, 100, 'الاسم لازم يكون حرفين على الأقل.', 'الاسم طويل زيادة.'),
  company: optionalText(150, 'اسم الشركة طويل زيادة.'),
  phone,
  address: optionalText(300, 'العنوان طويل زيادة.'),
  location: latLng.optional().nullable(),
  paymentNumber: optionalText(60, 'رقم الدفع طويل زيادة.'),
  accountNumber: optionalText(60, 'رقم الحساب البنكي طويل زيادة.'),
  emailNotifications: z.boolean().optional(),
  vehicleType: vehicleType.optional(),
  plate: optionalText(20, 'رقم العربية طويل زيادة.'),
  capacityTons: capacityTons.optional().nullable(),
  delivery: deliveryTermsSchema.optional()
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({
  token: z.string({ required_error: 'اللينك ناقص.' }).trim().regex(/^[A-Za-z0-9_-]{40,60}$/, 'لينك تغيير كلمة السر مش صحيح.'),
  password
});

const b64url = (max) => z.string().trim().min(10).max(max).regex(/^[A-Za-z0-9_-]+={0,2}$/, 'المفتاح مش صحيح.');
export const pushSubscribeSchema = z.object({
  endpoint: z.string().trim().url('عنوان الإشعارات مش صحيح.').max(1000),
  keys: z.object({ p256dh: b64url(200), auth: b64url(100) })
});
export const pushUnsubscribeSchema = z.object({ endpoint: z.string().trim().max(1000) });

const price = z.coerce
  .number({ invalid_type_error: 'السعر لازم يكون رقم.' })
  .positive('السعر لازم يكون أكبر من صفر.')
  .max(100000000, 'السعر كبير زيادة.')
  // Prices are stored with at most 2 decimal places (piastres).
  .transform((value) => Math.round(value * 100) / 100)
  .refine((value) => value > 0, 'السعر لازم يكون أكبر من صفر.');

export const offerCreateSchema = z.object({
  categoryId: objectId('اختار القسم.'),
  masterItemId: objectId('اختار المنتج من الكتالوج.'),
  classType: z.enum(['A', 'B', 'C'], { errorMap: () => ({ message: 'اختار الفئة A أو B أو C.' }) }),
  material: trimmed(2, 200, 'اكتب الخامة / المواصفات.', 'المواصفات طويلة زيادة.'),
  price,
  unitConfirmed: z.literal(true, { errorMap: () => ({ message: 'لازم تأكد وحدة القياس.' }) }),
  description: optionalText(1000, 'الوصف طويل زيادة.'),
  brand: optionalText(60, 'اسم الماركة طويل زيادة.'),
  warehouseId: objectId('اختار المخزن.').optional(),
  stock: z.coerce
    .number({ invalid_type_error: 'اكتب الرصيد اللي عندك في المخزن.' })
    .min(0, 'الرصيد مينفعش يكون بالسالب.')
    .max(100000000, 'الرصيد كبير زيادة.')
});

export const offerStockSchema = z.object({
  mode: z.enum(['add', 'set']),
  quantity: z.coerce.number({ invalid_type_error: 'اكتب الكمية.' }).min(0, 'الكمية مينفعش تكون بالسالب.').max(100000000, 'الكمية كبيرة زيادة.'),
  note: optionalText(200, 'الملاحظة طويلة زيادة.')
});

export const offerBrandSchema = z.object({ brand: optionalText(60, 'اسم الماركة طويل زيادة.') });

export const offerWarehouseSchema = z.object({ warehouseId: objectId('اختار المخزن.') });


export const offerPriceSchema = z.object({
  price,
  note: optionalText(200, 'الملاحظة طويلة زيادة.')
});

export const bulkPriceSchema = z.object({
  changes: z
    .array(z.object({ id: objectId('العرض مش صحيح.'), price }))
    .min(1, 'غيّر سعر عرض واحد على الأقل.')
    .max(200, 'أقصى ٢٠٠ عرض مرة واحدة.'),
  note: optionalText(200, 'الملاحظة طويلة زيادة.')
});

// Rows from the supplier's Excel template (parsed in the browser, sent in batches).
export const offerImportSchema = z.object({
  rows: z
    .array(
      z.object({
        masterItemId: objectId('المنتج مش صحيح.'),
        classType: z.enum(['A', 'B', 'C'], { errorMap: () => ({ message: 'الفئة لازم تكون A أو B أو C.' }) }),
        price,
        material: z.string().trim().max(200, 'المواصفات طويلة زيادة.').optional().transform((v) => (v && v.length >= 2 ? v : '')),
        description: optionalText(500, 'الملاحظة طويلة زيادة.'),
        stock: z.coerce.number().min(0).max(100000000).optional()
      })
    )
    .min(1, 'مفيش ولا سعر في الملف.')
    .max(100, 'أقصى ١٠٠ سطر في الدفعة.'),
  warehouseId: objectId('اختار المخزن.').optional()
});

export const cancelOrderSchema = z.object({ reason: optionalText(300, 'السبب طويل زيادة.') });

export const siteSchema = z.object({
  name: trimmed(2, 60, 'اسم الموقع لازم يكون حرفين على الأقل.', 'اسم الموقع طويل زيادة.'),
  address: optionalText(300, 'العنوان طويل زيادة.'),
  location: latLng
});

export const priceDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject'], { errorMap: () => ({ message: 'القرار لازم يكون موافقة أو رفض.' }) }),
  reason: optionalText(200, 'السبب طويل زيادة.')
});

export const offerActiveSchema = z.object({
  active: z.boolean({ required_error: 'حالة العرض مطلوبة.', invalid_type_error: 'حالة العرض مطلوبة.' })
});

const optionalNumberParam = z
  .union([z.string(), z.number()])
  .optional()
  .transform((value) => (value === undefined || value === '' ? undefined : Number(value)))
  .refine((value) => value === undefined || Number.isFinite(value), 'رقم مش صحيح.');

export const browseQuerySchema = z.object({
  category: z.string().optional().refine((v) => !v || mongoose.isValidObjectId(v), 'القسم مش صحيح.'),
  masterItem: z.string().optional().refine((v) => !v || mongoose.isValidObjectId(v), 'المنتج مش صحيح.'),
  classType: z.enum(['A', 'B', 'C']).optional().or(z.literal('').transform(() => undefined)),
  minPrice: optionalNumberParam,
  maxPrice: optionalNumberParam,
  lat: optionalNumberParam.refine((v) => v === undefined || (v >= -90 && v <= 90), 'خط العرض مش صحيح.'),
  lng: optionalNumberParam.refine((v) => v === undefined || (v >= -180 && v <= 180), 'خط الطول مش صحيح.'),
  brand: z.string().trim().max(60).optional(),
  sort: z.enum(['price_asc', 'price_desc', 'newest', 'nearest', 'rating']).optional().default('price_asc')
});

const quantity = z.coerce
  .number({ invalid_type_error: 'الكمية لازم تكون رقم.' })
  .positive('الكمية لازم تكون أكبر من صفر.')
  .max(1000000, 'الكمية كبيرة زيادة.')
  .transform((value) => Math.round(value * 1000) / 1000)
  .refine((value) => value > 0, 'الكمية لازم تكون أكبر من صفر.');

// Either one offer (offerId + quantity) or a cart of up to 30 lines from one supplier.
export const orderCreateSchema = z
  .object({
    offerId: objectId('العرض مش صحيح.').optional(),
    quantity: quantity.optional(),
    items: z
      .array(z.object({ offerId: objectId('العرض مش صحيح.'), quantity }))
      .max(30, 'أقصى عدد منتجات في الطلب الواحد ٣٠.')
      .optional(),
    note: optionalText(500, 'الملاحظة طويلة زيادة.'),
    deliveryLocation: latLng,
    deliveryAddress: optionalText(300, 'العنوان طويل زيادة.'),
    siteId: objectId('الموقع مش صحيح.').optional()
  })
  .superRefine((value, ctx) => {
    if (value.items && value.items.length > 0) {
      const seen = new Set();
      value.items.forEach((item, index) => {
        if (seen.has(item.offerId)) {
          ctx.addIssue({ code: 'custom', path: ['items', index, 'offerId'], message: 'المنتج ده متكرر في الطلب.' });
        }
        seen.add(item.offerId);
      });
      return;
    }
    if (!value.offerId) ctx.addIssue({ code: 'custom', path: ['offerId'], message: 'اختار منتج تطلبه.' });
    if (value.quantity === undefined) ctx.addIssue({ code: 'custom', path: ['quantity'], message: 'الكمية مطلوبة.' });
  });

export const orderConfirmSchema = z.object({
  expectedDelivery: z
    .string({ required_error: 'حدد ميعاد التسليم المتوقع.' })
    .refine((value) => !Number.isNaN(Date.parse(value)), 'ميعاد التسليم مش صحيح.')
    .transform((value) => new Date(value))
    .refine((date) => date.getTime() > Date.now() - 10 * 60 * 1000, 'ميعاد التسليم لازم يكون في المستقبل.')
    .refine((date) => date.getTime() < Date.now() + 366 * 24 * 60 * 60 * 1000, 'ميعاد التسليم بعيد أوي.')
});

export const orderRescheduleSchema = z.object({
  expectedDelivery: z
    .string({ required_error: 'حدد ميعاد التسليم الجديد.' })
    .refine((value) => !Number.isNaN(Date.parse(value)), 'الميعاد مش صحيح.')
    .transform((value) => new Date(value))
    // Today is allowed (the goods may have just arrived), not earlier days.
    .refine((date) => date.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }) >= new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }), 'الميعاد مينفعش يبقى في يوم فات.')
    .refine((date) => date.getTime() < Date.now() + 366 * 24 * 60 * 60 * 1000, 'الميعاد بعيد أوي.'),
  reason: optionalText(200, 'السبب طويل زيادة.')
});

export const orderRejectSchema = z.object({
  reason: optionalText(300, 'سبب الرفض طويل زيادة.')
});

const optionalCoord = (min, max) =>
  z
    .string()
    .optional()
    .transform((value) => (value === undefined || value.trim() === '' ? undefined : Number(value)))
    .refine((value) => value === undefined || (Number.isFinite(value) && value >= min && value <= max), 'الموقع مش صحيح.');

// Multipart text fields always arrive as strings.
export const deliveryFieldsSchema = z.object({
  // Optional: when a Wasla driver took the order the server uses their name.
  driverName: z
    .string()
    .trim()
    .max(100, 'اسم السواق طويل زيادة.')
    .optional()
    .transform((v) => (v ? v : undefined)),
  // Single-line orders may send deliveredQuantity; cart orders send `items` as a
  // JSON string: [{ "id": "<line id>", "deliveredQuantity": 7 }, ...].
  deliveredQuantity: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === undefined || value === '' ? undefined : Number(value)))
    .refine((value) => value === undefined || Number.isFinite(value), 'الكمية المستلمة لازم تكون رقم.')
    .refine((value) => value === undefined || value >= 0, 'الكمية المستلمة مينفعش تكون بالسالب.')
    .transform((value) => (value === undefined ? undefined : Math.round(value * 1000) / 1000)),
  items: z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined || value.trim() === '') return undefined;
      try {
        return JSON.parse(value);
      } catch {
        ctx.addIssue({ code: 'custom', message: 'الكميات المستلمة مش صحيحة.' });
        return z.NEVER;
      }
    })
    .pipe(
      z
        .array(
          z.object({
            id: objectId('المنتج مش صحيح.'),
            deliveredQuantity: z
              .number({ invalid_type_error: 'الكمية المستلمة لازم تكون رقم.' })
              .finite('الكمية المستلمة لازم تكون رقم.')
              .min(0, 'الكمية المستلمة مينفعش تكون بالسالب.')
              .transform((value) => Math.round(value * 1000) / 1000)
          })
        )
        .max(30)
        .optional()
    ),
  deliveryNote: optionalText(500, 'الملاحظة طويلة زيادة.'),
  // Accepts Arabic-Indic digits too (٠١٢٣ / ۰۱۲۳).
  deliveryPin: z
    .string({ required_error: 'اكتب كود التسليم اللي مع السواق.' })
    .transform((value) =>
      value
        .trim()
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    )
    .refine((value) => /^\d{4}$/.test(value), 'كود التسليم ٤ أرقام.'),
  // Optional device location (the browser may refuse); multipart → strings.
  lat: optionalCoord(-90, 90),
  lng: optionalCoord(-180, 180),
  accuracy: optionalCoord(0, 100000)
});

export const ordersQuerySchema = z.object({
  status: z.enum(['pending', 'confirmed', 'completed', 'rejected']).optional().or(z.literal('').transform(() => undefined))
});

export const statusDecisionSchema = z.object({
  status: z.enum(['approved', 'rejected'], { errorMap: () => ({ message: 'القرار لازم يكون موافقة أو رفض.' }) })
});

export const categorySchema = z.object({
  name: trimmed(2, 80, 'اسم القسم لازم يكون حرفين على الأقل.', 'اسم القسم طويل زيادة.'),
  icon: z.string().trim().max(16, 'الأيقونة طويلة زيادة.').optional().default('📦')
});

export const masterItemSchema = z.object({
  categoryId: objectId('اختار القسم.'),
  name: trimmed(2, 120, 'اسم المنتج لازم يكون حرفين على الأقل.', 'اسم المنتج طويل زيادة.'),
  defaultUnit: trimmed(1, 30, 'وحدة القياس مطلوبة.', 'وحدة القياس طويلة زيادة.')
});

export const masterItemUpdateSchema = z
  .object({
    name: trimmed(2, 120, 'اسم المنتج لازم يكون حرفين على الأقل.', 'اسم المنتج طويل زيادة.').optional(),
    defaultUnit: trimmed(1, 30, 'وحدة القياس مطلوبة.', 'وحدة القياس طويلة زيادة.').optional(),
    // Tons per unit for transport pricing; null clears it (guess from the unit).
    unitTons: z.union([z.null(), z.coerce.number().min(0, 'الوزن مينفعش بالسالب.').max(100, 'الوزن كبير زيادة.')]).optional()
  })
  .refine((v) => v.name !== undefined || v.defaultUnit !== undefined || v.unitTons !== undefined, { message: 'مفيش حاجة تتعدل.' });

export const adminListQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional().or(z.literal('').transform(() => undefined)),
  role: z.enum(['contractor', 'supplier', 'admin', 'driver', 'staff', 'customer']).optional().or(z.literal('').transform(() => undefined)),
  // Department (catalog category): suppliers with offers in it / contractors who ordered from it.
  category: z
    .string()
    .regex(/^[a-f0-9]{24}$/i, 'القسم مش صحيح.')
    .optional()
    .or(z.literal('').transform(() => undefined))
});

export const assistantMessageSchema = z.object({
  message: z
    .string({ required_error: 'اكتب رسالتك.', invalid_type_error: 'اكتب رسالتك.' })
    .trim()
    .min(1, 'اكتب رسالتك.')
    .max(300, 'الرسالة طويلة زيادة، اختصرها شوية.')
});

export const adminOrdersQuerySchema = z.object({
  status: z.enum(['pending', 'confirmed', 'completed', 'rejected']).optional().or(z.literal('').transform(() => undefined)),
  shortage: z.enum(['1', 'true']).optional()
});

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'التاريخ مش صحيح.')
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'التاريخ مش صحيح.');
export const reportQuerySchema = z
  .object({ from: day.optional(), to: day.optional() })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'بداية الفترة لازم تكون قبل نهايتها.', path: ['to'] });

const boqQty = z.coerce
  .number({ invalid_type_error: 'الكمية لازم تكون رقم.' })
  .positive('الكمية لازم تكون أكبر من صفر.')
  .max(1000000, 'الكمية كبيرة زيادة.')
  .transform((v) => Math.round(v * 1000) / 1000);

export const boqMatchSchema = z.object({
  lines: z
    .array(
      z.object({
        name: z.string().trim().min(1, 'اسم البند فاضي.').max(200, 'اسم البند طويل زيادة.'),
        quantity: boqQty,
        unit: z.string().trim().max(30).optional(),
        note: z.string().trim().max(200).optional()
      })
    )
    .min(1, 'المقايسة فاضية.')
    .max(300, 'أقصى ٣٠٠ بند في المقايسة الواحدة.')
});

export const boqPriceSchema = z.object({
  lines: z
    .array(z.object({ masterItemId: objectId('البند مش صحيح.'), quantity: boqQty, text: z.string().trim().max(200).optional() }))
    .min(1, 'مفيش بنود متطابقة.')
    .max(300),
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
  classType: z.enum(['A', 'B', 'C']).optional()
});

// ── WhatsApp ordering ─────────────────────────────────
export const whatsappNumberSchema = z.object({
  number: z.string().trim().max(30, 'الرقم طويل زيادة.').optional().default('')
});

export const waDraftSchema = z.object({
  source: z.enum(['cart', 'boq', 'boq-file', 'calculator', 'package', 'prices', 'catalog', 'other']).optional().default('other'),
  lines: z
    .array(
      z.object({
        offerId: objectId('العرض مش صحيح.').optional(),
        masterItemId: objectId('المنتج مش صحيح.').optional(),
        name: trimmed(1, 200, 'اسم المنتج مطلوب.', 'اسم المنتج طويل زيادة.'),
        // 0 = not said yet (ordered from the prices page); the team asks in the chat.
        quantity: z.coerce.number({ invalid_type_error: 'الكمية لازم تكون رقم.' }).min(0).max(1000000).optional().default(0),
        unit: optionalText(40, 'الوحدة طويلة زيادة.')
      })
    )
    .max(60, 'أقصى عدد بنود ٦٠.')
    .optional()
    .default([]),
  location: latLng.optional().nullable(),
  address: optionalText(300, 'العنوان طويل زيادة.'),
  note: optionalText(500, 'الملاحظة طويلة زيادة.')
});

export const staffSchema = z.object({
  name: trimmed(2, 100, 'الاسم لازم يكون حرفين على الأقل.', 'الاسم طويل زيادة.'),
  phone,
  email
});

export const waContractorSchema = z.object({
  name: trimmed(2, 100, 'الاسم لازم يكون حرفين على الأقل.', 'الاسم طويل زيادة.'),
  phone,
  email,
  company: optionalText(150, 'اسم الشركة طويل زيادة.')
});

export const waOrdersSchema = z
  .object({
    contractorId: objectId('اختار المقاول.'),
    items: z
      .array(z.object({ offerId: objectId('العرض مش صحيح.'), quantity }))
      .min(1, 'اختار منتج واحد على الأقل.')
      .max(60, 'أقصى عدد منتجات ٦٠.'),
    deliveryLocation: latLng,
    deliveryAddress: optionalText(300, 'العنوان طويل زيادة.'),
    note: optionalText(500, 'الملاحظة طويلة زيادة.'),
    draftCode: z.string().trim().max(20).optional()
  })
  .superRefine((value, ctx) => {
    const seen = new Set();
    value.items.forEach((item, index) => {
      if (seen.has(item.offerId)) ctx.addIssue({ code: 'custom', path: ['items', index, 'offerId'], message: 'العرض ده متكرر.' });
      seen.add(item.offerId);
    });
  });

export const adminSupplierSchema = z.object({
  name: trimmed(2, 100, 'الاسم لازم يكون حرفين على الأقل.', 'الاسم طويل زيادة.'),
  company: optionalText(150, 'اسم الشركة طويل زيادة.'),
  phone,
  email,
  address: optionalText(300, 'العنوان طويل زيادة.')
});

export const licenseReviewSchema = z.object({
  decision: z.enum(['approve', 'reject'], { errorMap: () => ({ message: 'اختار قبول أو رفض.' }) }),
  note: optionalText(300, 'الملاحظة طويلة زيادة.')
});

// A product photo hosted elsewhere: an https link to an image.
export const imageUrlSchema = z.object({
  url: z
    .string({ required_error: 'حط لينك الصورة.' })
    .trim()
    .max(1000, 'اللينك طويل زيادة.')
    .url('اللينك مش صحيح.')
    .refine((u) => u.startsWith('https://'), 'لازم اللينك يبدأ بـ https://'),
  credit: z
    .object({
      author: optionalText(200, 'الاسم طويل زيادة.'),
      license: optionalText(60, 'الرخصة طويلة زيادة.'),
      licenseUrl: optionalText(500, 'اللينك طويل زيادة.'),
      source: optionalText(1000, 'اللينك طويل زيادة.')
    })
    .optional()
});

export const adminSupplierOffersSchema = z.object({
  warehouseId: objectId('اختار المخزن.').optional(),
  offers: z
    .array(
      z.object({
        masterItemId: objectId('المنتج مش صحيح.'),
        classType: z.enum(['A', 'B', 'C']),
        material: optionalText(120, 'الخامة طويلة زيادة.'),
        price: z.coerce.number().positive().max(100000000),
        description: optionalText(1000, 'الوصف طويل زيادة.'),
        brand: optionalText(60, 'الماركة طويلة زيادة.'),
        stock: z.coerce.number().min(0).max(100000000)
      })
    )
    .min(1)
    .max(500)
});

export const packageQuoteSchema = z.object({
  size: z.coerce.number().positive().max(100000).optional(),
  location: latLng.optional().nullable()
});

export const packageSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/, 'الرابط حروف إنجليزي صغيرة وأرقام وشرطة بس.'),
  name: trimmed(2, 80, 'اسم الباقة قصير.', 'اسم الباقة طويل زيادة.'),
  description: optionalText(300, 'الوصف طويل زيادة.'),
  basis: z.object({
    label: trimmed(1, 60, 'اكتب على إيه بتتحسب الباقة.', 'طويل زيادة.'),
    unit: trimmed(1, 20, 'اكتب الوحدة.', 'الوحدة طويلة زيادة.'),
    default: z.coerce.number().positive(),
    min: z.coerce.number().min(0),
    max: z.coerce.number().positive(),
    step: z.coerce.number().positive().default(1)
  }),
  items: z
    .array(
      z.object({
        masterItemId: objectId('المنتج مش صحيح.'),
        perUnit: z.coerce.number().min(0).default(0),
        fixed: z.coerce.number().min(0).default(0),
        note: optionalText(120, 'الملاحظة طويلة زيادة.')
      })
    )
    .min(1, 'ضيف منتج واحد على الأقل.')
    .max(30),
  active: z.boolean().default(true),
  order: z.coerce.number().int().min(0).max(999).default(0)
});
