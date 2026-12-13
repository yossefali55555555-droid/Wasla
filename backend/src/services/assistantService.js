import { orderLines } from './orderItems.js';
// Wasla assistant: answers questions about the site using live data.
// Rule-based (no AI service, no cost). Every query is scoped to the
// requesting user exactly like the rest of the API.
import { MasterItem, Offer, Order, User } from '../models/index.js';
import { serializeOffer } from '../utils/serialize.js';
import { haversineKm, fromPoint, roundKm } from '../utils/geo.js';
import { roundMoney, formatQuantity } from '../utils/money.js';
import { detectIntent, scoreItems, itemsForBundle, BUNDLES } from './assistantNlp.js';

const STATUS_LABELS = {
  pending: 'مستني تأكيد المورد',
  confirmed: 'متأكد وفي الطريق',
  completed: 'اتسلم',
  rejected: 'مرفوض'
};

const CHIPS = {
  contractor: [
    'أرخص حديد تسليح 16 مم', 'ببني حمام محتاج إيه؟', 'حالة طلباتي', 'إزاي أطلب؟', 'إزاي أأكد الاستلام؟',
    'تأسيس كهرباء شقة', 'إزاي أدفع للمورد؟', 'يعني إيه العجز؟', 'البضاعة وصلت بايظة', 'المورد اتأخر'
  ],
  supplier: [
    'سعري فين من السوق؟', 'طلبات جديدة', 'إزاي أضيف عرض؟', 'عرضي مش ظاهر ليه؟', 'إزاي أغير السعر؟',
    'إزاي أأكد الطلب؟', 'يعني إيه العجز؟', 'إزاي أغير مكان النشاط؟', 'مين بيشوف رقم الدفع بتاعي؟'
  ],
  admin: ['حالة الطلبات']
};

const chipsFor = (role) => CHIPS[role] || CHIPS.contractor;

/** The questions people ask most, grouped, shown as buttons (no typing needed). */
const MENU = {
  contractor: [
    { title: 'أسعار ومنتجات', icon: 'tag', items: ['أرخص حديد تسليح 16 مم', 'أرخص أسمنت', 'سعر 10 طن زلط', 'ببني حمام محتاج إيه؟', 'تأسيس كهرباء شقة'] },
    { title: 'طلباتي', icon: 'truck', items: ['حالة طلباتي', 'السواق فين؟', 'إزاي أأكد الاستلام؟', 'المورد اتأخر'] },
    { title: 'إزاي أعمل', icon: 'info', items: ['إزاي أطلب؟', 'النقل بيتحسب إزاي؟', 'إزاي أرفع مقايسة؟', 'إزاي أدفع للمورد؟', 'يعني إيه نفد؟'] },
    { title: 'مشاكل', icon: 'alert', items: ['يعني إيه العجز؟', 'البضاعة وصلت بايظة', 'عايز ألغي طلب'] }
  ],
  supplier: [
    { title: 'أسعاري ومخزوني', icon: 'tag', items: ['سعري فين من السوق؟', 'إيه اللي قرب يخلص؟', 'إزاي أزود الرصيد؟', 'إزاي أغير السعر؟'] },
    { title: 'الطلبات', icon: 'inbox', items: ['طلبات جديدة', 'إزاي أأكد الطلب؟', 'إزاي أختار سواق؟', 'يعني إيه العجز؟'] },
    { title: 'إزاي أعمل', icon: 'info', items: ['إزاي أضيف عرض؟', 'عرضي مش ظاهر ليه؟', 'إزاي أضيف مخزن؟', 'النقل بيتحسب إزاي؟', 'مين بيشوف رقم الدفع بتاعي؟'] }
  ]
};
const menuFor = (role) => MENU[role] || MENU.contractor;

const FAQ = {
  password: {
    all: {
      text: 'لو نسيت كلمة السر: في صفحة الدخول دوس «نسيت كلمة السر؟» واكتب إيميلك، وهيوصلك لينك تغيّرها بيه (شغال ساعة). لو الإيميل موصلش، كلّم إدارة وصلة وهيبعتولك لينك على الواتساب.',
      links: [{ label: 'نسيت كلمة السر', to: '/forgot-password' }]
    }
  },
  register: {
    all: {
      text: 'التسجيل مجاني:',
      steps: [
        'دوس «إنشاء حساب» واختار: مقاول ولا مورد.',
        'اكتب الاسم والموبايل والإيميل وكلمة سر (8 حروف على الأقل، فيها حروف وأرقام).',
        'المورد لازم يحدد مكان نشاطه على الخريطة ويكتب رقم الدفع (فودافون كاش أو إنستاباي).',
        'الحساب بيتراجع من الإدارة، وأول ما يتفعّل تقدر تستخدم الموقع.'
      ]
    }
  },
  editProfile: {
    contractor: { text: 'من «حسابي» تقدر تعدّل الاسم والشركة والموبايل والعنوان. الإيميل اللي بتسجل بيه مش بيتغير من الموقع، ولو محتاج تغيّره كلّم الإدارة.', links: [{ label: 'حسابي', to: '/profile' }] },
    supplier: { text: 'من «حسابي» تقدر تعدّل الاسم والشركة والموبايل والعنوان ورقم الدفع ورقم الحساب البنكي ومكان النشاط. الإيميل مش بيتغير من الموقع.', links: [{ label: 'حسابي', to: '/profile' }] }
  },
  changeLocation: {
    contractor: { text: 'مكان التسليم بتحدده مع كل طلب على الخريطة، فتقدر تطلب لأي موقع شغل. ولو عايز ترتب العروض حسب مكان معين، دوس «الأقرب ليّا» في صفحة العروض وحرّك الدبوس.', links: [{ label: 'تصفح العروض', to: '/contractor/browse' }] },
    supplier: { text: 'مكان النشاط بيتغير من «حسابي»، دوس «غيّر المكان على الخريطة» وحرّك الدبوس. المسافة اللي بتظهر للمقاولين بتتحسب منه.', links: [{ label: 'حسابي', to: '/profile' }] }
  },
  offerHidden: {
    supplier: {
      text: 'العرض بيظهر للمقاولين بس لما يتحقق التلاتة دول:',
      steps: ['الإدارة توافق عليه (حالته «معتمد»).', 'يكون شغال ومش متوقف مؤقتًا.', 'حسابك نفسه يكون مفعّل.'],
      links: [{ label: 'عروضي', to: '/supplier/offers' }]
    },
    contractor: { text: 'العروض بتظهر بعد موافقة الإدارة بس. لو منتج مش ظاهر، يبقى مفيش مورد عارضه دلوقتي.' }
  },
  editOffer: {
    supplier: { text: 'لو عايز تغيّر أسعار كتير مرة واحدة (زي تحديث الحديد والأسمنت كل أسبوع) ادخل صفحة «الأسعار»: تقدر تكتب الأسعار الجديدة أو تزوّد/تقلّل بنسبة. ولعرض واحد: من «عروضي» دوس «عدّل السعر» جنب العرض واكتب السعر الجديد. السعر بيتبعت للإدارة توافق عليه، ولحد الموافقة العرض شغال بسعره الحالي. وتقدر تلغي الطلب قبل الموافقة. الطلبات القديمة مش بتتأثر لأنها محتفظة بالسعر وقت الطلب.', links: [{ label: 'الأسعار', to: '/supplier/prices' }, { label: 'عروضي', to: '/supplier/offers' }] },
    contractor: { text: 'أسعار العروض بيحددها الموردين. وسعر طلبك بيتثبت لحظة ما تبعته، فأي تغيير بعد كده مش بيأثر عليه.' }
  },
  editOrder: {
    contractor: { text: 'الطلب مش بيتعدّل بعد ما يتبعت. لو لسه المورد ما أكدهوش، كلّمه يرفضه واعمل طلب جديد بالكمية الصح. ولو الكمية اللي هتوصل أقل، سجّلها وقت الاستلام والفاتورة هتتظبط لوحدها.', links: [{ label: 'طلباتي', to: '/contractor/orders' }] },
    supplier: { text: 'الطلب مش بيتعدّل. لو الكمية مش متوفرة، تقدر ترفض الطلب قبل التأكيد وتكتب السبب، أو توصّل اللي متاح والمقاول يسجّل الكمية اللي وصلت.' }
  },
  returns: {
    contractor: {
      text: 'مفيش نظام مرتجعات في الموقع، بس تقدر توثّق المشكلة وقت الاستلام:',
      steps: ['سجّل الكمية السليمة بس في خانة الكمية المستلمة.', 'اكتب المشكلة في ملاحظة الاستلام.', 'صوّر البضاعة.', 'كلّم المورد من رقمه اللي في تفاصيل الطلب.'],
      links: [{ label: 'طلباتي', to: '/contractor/orders' }]
    },
    supplier: { text: 'لو المقاول استلم كمية أقل بسبب بضاعة تالفة، الفاتورة بتتحسب على اللي اتسلم بس، وبيوصلك إشعار بالعجز. تقدر تتواصل معاه من رقمه اللي في تفاصيل الطلب.' }
  },
  late: {
    contractor: { text: 'لو التسليم اتأخر عن الميعاد المتوقع، كلّم المورد من رقمه اللي في تفاصيل الطلب. وما تأكدش الاستلام غير لما البضاعة توصل فعلًا والسواق موجود.', links: [{ label: 'طلباتي', to: '/contractor/orders' }] },
    supplier: { text: 'لو هتتأخر عن الميعاد، كلّم المقاول من رقمه اللي في تفاصيل الطلب وبلّغه بالميعاد الجديد.' }
  },
  deliveryTime: {
    all: { text: 'ميعاد التسليم بيحدده المورد لما يأكد الطلب (اليوم والساعة)، وبيظهر في تفاصيل الطلب وفي الإشعار. مفيش مدة ثابتة لأنها بتفرق من مورد للتاني.' }
  },
  contactOther: {
    contractor: { text: 'في صفحة أي طلب فيه جزء «الرسايل»: اكتب للمورد على طول وابعت صور لو محتاج، وهيوصله إشعار. الرسايل بتفضل متسجلة على الطلب لو حصل خلاف. ورقم المورد بيظهر في تفاصيل الطلب بعد ما يأكده.', links: [{ label: 'طلباتي', to: '/contractor/orders' }] },
    supplier: { text: 'في صفحة أي طلب فيه جزء «الرسايل»: اكتب للمقاول على طول وابعت صور لو محتاج، وهيوصله إشعار. الرسايل بتفضل متسجلة على الطلب لو حصل خلاف. ورقم المقاول ظاهر في تفاصيل الطلب كمان.', links: [{ label: 'الطلبات', to: '/supplier/orders' }] }
  },
  minimum: {
    all: { text: 'الموقع مش بيحط حد أدنى للكمية، وأي كمية أكبر من صفر ينفع تتطلب، وكمان الكسور زي 1.5 طن. بس المورد من حقه يرفض الطلب لو الكمية مش مناسبة له.' }
  },
  fees: {
    all: { text: 'التسجيل في وصلة مجاني. والدفع بيتم مباشرة بين المقاول والمورد برّه الموقع (فودافون كاش أو إنستاباي أو تحويل بنكي)، ومفيش دفع إلكتروني جوه الموقع.' }
  },
  trust: {
    all: {
      text: 'وصلة بتقلل المخاطرة بكذا طريقة:',
      steps: [
        'كل حساب مقاول أو مورد بيتراجع من الإدارة قبل ما يتفعّل.',
        'كل عرض بيتراجع قبل ما يظهر.',
        'بيانات الدفع بتظهر بعد تأكيد الطلب بس.',
        'الاستلام بيتوثّق بتوقيع السواق وصورة البضاعة، والفاتورة بتتحسب على اللي وصل فعلًا.'
      ]
    }
  },
  photo: {
    all: { text: 'صورة البضاعة اختيارية لو الكمية وصلت كاملة، لكن لو فيه عجز لازم تصوّر البون أو الحمولة عشان العجز يتثبت. الصور والتوقيعات بتتحفظ بأمان، ومش بيشوفها غير المقاول والمورد بتوع الطلب والإدارة.' }
  },
  units: {
    all: { text: 'كل منتج في الكتالوج له وحدة قياس ثابتة (قطعة، متر، طن، متر مكعب…). السعر بيبقى لكل وحدة، والكمية بتتكتب بنفس الوحدة، وينفع كسور زي 2.5.' }
  },
  comparison: {
    contractor: {
      text: 'تحليل الأسعار بيظهر تحت العروض لأي منتج عليه موردين اتنين أو أكتر:',
      steps: ['الأرخص والأغلى ومتوسط السعر.', 'رسم يقارن أسعار كل الموردين.', 'لما ترتب بالأقرب: علامة «الأقرب» و«أفضل قيمة» (أقرب مورد مش الأرخص).'],
      links: [{ label: 'تصفح العروض', to: '/contractor/browse' }]
    },
    supplier: { text: 'المقاولين بيشوفوا أسعار كل الموردين على نفس المنتج جنب بعض. اسألني «سعري فين من السوق؟» وأنا أقولك ترتيبك.' }
  },
  notifications: {
    all: { text: 'الجرس اللي فوق بيوريك آخر الإشعارات: طلبات جديدة، وتأكيد طلب، واستلام، وموافقة على حساب أو عرض. بيتحدّث لوحده كل نص دقيقة تقريبًا، ولما تدوس على أي إشعار يوديك للصفحة بتاعته. ولو عايز الإشعارات توصلك على الموبايل حتى والموقع مقفول، فعّلها من صفحة الإشعارات («فعّل الإشعارات»). على الآيفون لازم تنزّل التطبيق الأول.', links: [{ label: 'كل الإشعارات', to: '/notifications' }] }
  },
  darkMode: {
    all: { text: 'دوس زرار القمر (أو الشمس) في الشريط اللي فوق علشان تبدّل بين الوضع الفاتح والغامق. الموقع بيفتكر اختيارك.' }
  },
  privacy: {
    contractor: { text: 'رقمك بيظهر للمورد في الطلبات اللي بتعملها عنده بس. والإدارة بتشوف البيانات علشان المراجعة.' },
    supplier: { text: 'رقم الدفع ورقم حسابك البنكي ورقم موبايلك بيظهروا للمقاول بعد ما تأكد طلبه بس، ومحدش تاني بيشوفهم غير الإدارة.' }
  },
  about: {
    all: { text: 'وصلة منصة بتجمع المقاولين وموردين مواد البناء في مصر. المقاول بيقارن الأسعار ويطلب، والمورد بيأكد ويوصّل، والاستلام بيتوثّق بتوقيع السواق، والفاتورة بتتحسب على الكمية اللي وصلت فعلًا.' }
  },
  order: {
    contractor: {
      text: 'الطلب بياخد دقيقة:',
      steps: [
        'افتح «تصفح العروض» واختار القسم أو المنتج.',
        'قارن الأسعار، ولو عايز الأقرب دوس «الأقرب ليّا».',
        'دوس «اطلب دلوقتي» لمنتج واحد، أو «ضيف للسلة» لو محتاج كذا منتج من نفس المورد: كلهم هيتبعتوا في طلب واحد من صفحة السلة.',
        'اكتب الكمية، وحدد مكان التسليم على الخريطة أو اختار موقع من «مواقع مشاريعي».',
        'المورد بيأكد ويحدد ميعاد التسليم، وهيوصلك إشعار.'
      ],
      links: [{ label: 'تصفح العروض', to: '/contractor/browse' }, { label: 'السلة', to: '/contractor/cart' }]
    },
    supplier: { text: 'الطلبات بتوصلك من المقاولين على عروضك المعتمدة. أول ما يوصل طلب جديد هيجيلك إشعار، وتأكده من صفحة الطلبات.', links: [{ label: 'الطلبات', to: '/supplier/orders' }] }
  },
  confirmOrder: {
    supplier: {
      text: 'تأكيد الطلب:',
      steps: ['افتح الطلب من «الطلبات».', 'دوس «أكّد وحدد الميعاد».', 'اختار يوم وساعة التسليم المتوقعة ودوس «أكّد الطلب».', 'المقاول هيشوف رقم الدفع ورقمك وميعاد التسليم.', 'هيظهرلك «كود التسليم» (٤ أرقام) في صفحة الطلب: اديه للسواق، والمقاول هيكتبه وقت الاستلام.'],
      links: [{ label: 'الطلبات', to: '/supplier/orders' }]
    },
    contractor: { text: 'المورد هو اللي بيأكد الطلب ويحدد ميعاد التسليم. أول ما يأكد هيوصلك إشعار، وبيانات الدفع ورقمه هيظهروا في تفاصيل الطلب.', links: [{ label: 'طلباتي', to: '/contractor/orders' }] }
  },
  delivery: {
    contractor: {
      text: 'تأكيد الاستلام بيتعمل مرة واحدة، والسواق واقف معاك:',
      steps: [
        'افتح الطلب واختار «أكّد الاستلام دلوقتي».',
        'خد من السواق «كود التسليم» (٤ أرقام) واكتبه. لو الكود غلط ٥ مرات بيتقفل والمورد يطلّع كود جديد.',
        'اكتب اسم السواق.',
        'عدّل الكمية لو اللي وصل أقل من المطلوب.',
        'خلّي السواق يوقّع على الشاشة. لو فيه عجز لازم تصوّر البون أو الحمولة.',
        'الفاتورة النهائية بتتحسب على الكمية اللي اتسلمت.'
      ],
      links: [{ label: 'طلباتي', to: '/contractor/orders' }]
    },
    supplier: { text: 'المقاول بيأكد الاستلام من موبايله والسواق موجود: كود التسليم اللي إديته للسواق، واسمه، والكمية اللي وصلت، وتوقيعه. الكود بتلاقيه في صفحة الطلب بعد ما تأكده. بعدها هيوصلك إشعار بالفاتورة النهائية.', links: [{ label: 'الطلبات', to: '/supplier/orders' }] }
  },
  shortage: {
    all: { text: 'العجز معناه إن الكمية اللي اتسلمت أقل من المطلوبة. الفاتورة النهائية بتتحسب على اللي وصل فعلًا (سعر الوحدة × الكمية المستلمة)، والمورد والإدارة بيوصلهم إشعار بالعجز والفاتورة الجديدة. وفي حالة العجز لازم تصوّر البون أو الحمولة وقت الاستلام.' }
  },
  payment: {
    contractor: { text: 'الدفع بيتم مباشرة بينك وبين المورد. بعد ما المورد يأكد الطلب، هتلاقي في تفاصيل الطلب رقم الدفع (فودافون كاش أو إنستاباي)، ورقم حسابه البنكي لو موجود، ورقم موبايله.', links: [{ label: 'طلباتي', to: '/contractor/orders' }] },
    supplier: { text: 'المقاول بيشوف رقم الدفع ورقم حسابك البنكي بعد ما تأكد الطلب بس. تقدر تعدّلهم من «حسابي».', links: [{ label: 'حسابي', to: '/profile' }] }
  },
  rating: {
    contractor: { text: 'نجوم المورد بتتحسب أوتوماتيك من الاستلامات الموقّعة على وصلة: نسبة الطلبات اللي وصلت كاملة من غير عجز، وقيمة اللي اتسلم فعلًا، والالتزام بميعاد التسليم، وقبول الطلبات. محدش يقدر يكتب تقييم بإيده. «مورد جديد» معناها لسه مكملش ٣ طلبات. وتقدر ترتّب العروض بـ«الأعلى تقييمًا».', links: [{ label: 'تصفح العروض', to: '/contractor/browse' }] },
    supplier: { text: 'تقييمك بيتحسب أوتوماتيك من طلباتك على وصلة: التسليم الكامل من غير عجز (الأهم)، وقيمة اللي اتسلم، والتسليم في الميعاد اللي حددته، وقبولك للطلبات. بيظهر بعد ٣ طلبات تتسلم، وتقدر تشوف تفاصيله في الرئيسية.', links: [{ label: 'الرئيسية', to: '/supplier' }] }
  },
  invoice: {
    all: { text: 'الفاتورة الأصلية = سعر الوحدة وقت الطلب × الكمية المطلوبة. الفاتورة النهائية = سعر الوحدة × الكمية اللي اتسلمت فعلًا، وبتتحسب على السيرفر. وأي تغيير في سعر العرض بعد الطلب مش بيأثر عليه. تقدر تنزّل الفاتورة PDF أو تبعتها على الواتساب من زرار «الفاتورة» في صفحة الطلب: مبدئية بعد تأكيد المورد، ونهائية بعد الاستلام.' }
  },
  addOffer: {
    supplier: {
      text: 'إضافة عرض:',
      steps: ['افتح «عروضي».', 'اختار القسم وبعدين المنتج من الكتالوج (وحدة القياس بتتملى لوحدها).', 'اختار الفئة A أو B أو C، واكتب الخامة والسعر.', 'أكّد الوحدة وابعت العرض. الإدارة بتراجعه، وأول ما يتوافق عليه بيظهر للمقاولين.'],
      links: [{ label: 'عروضي', to: '/supplier/offers' }]
    },
    contractor: { text: 'العروض بيضيفها الموردين. انت كمقاول تقدر تتصفحها وتطلب منها.', links: [{ label: 'تصفح العروض', to: '/contractor/browse' }] }
  },
  missingProduct: {
    all: { text: 'المنتجات بتتضاف للكتالوج الموحّد من الإدارة بس، علشان الأسماء والوحدات تفضل ثابتة والمقارنة تبقى دقيقة. لو منتج ناقص، كلّم إدارة وصلة وهي تضيفه.' }
  },
  nearest: {
    contractor: { text: 'في «تصفح العروض» دوس «الأقرب ليّا». الموقع هيحدد مكانك تلقائي (أو حرّك الدبوس على الخريطة)، والعروض هتترتب من الأقرب للأبعد، وجنب كل عرض المسافة بالكيلو.', links: [{ label: 'تصفح العروض', to: '/contractor/browse' }] },
    supplier: { text: 'المقاولين بيشوفوا المسافة بينهم وبينك حسب مكان نشاطك اللي على الخريطة. اتأكد إنه مظبوط من «حسابي».', links: [{ label: 'حسابي', to: '/profile' }] }
  },
  cancel: {
    supplier: { text: 'تقدر ترفض أي طلب لسه «مستني تأكيدك» من صفحة الطلب («ارفض الطلب»)، وتكتب السبب لو حابب. بعد التأكيد مينفعش الرفض.', links: [{ label: 'الطلبات', to: '/supplier/orders' }] },
    contractor: { text: 'تقدر تلغي طلبك طول ما هو «مستني تأكيد المورد»: افتح الطلب ودوس «الغي الطلب»، والمورد هيوصله إشعار. بعد ما المورد يأكد مينفعش الإلغاء من الموقع، كلّمه من رقمه في تفاصيل الطلب. ولو عايز تطلب نفس الحاجات تاني، دوس «اطلبه تاني» في أي طلب قديم.', links: [{ label: 'طلباتي', to: '/contractor/orders' }] }
  },
  classes: {
    all: { text: 'الفئة بتوضح مستوى الجودة: A أعلى جودة، وB متوسطة، وC اقتصادية. المقارنة بتبقى أدق لما تقارن نفس الفئة.' }
  },
  activation: {
    all: { text: 'كل حساب جديد بيتراجع من الإدارة علشان نضمن إن كل المقاولين والموردين حقيقيين. أول ما الحساب يتفعّل هيوصلك إشعار وتقدر تستخدم الموقع.' }
  },
  app: {
    all: { text: 'تقدر تنزّل وصلة على موبايلك زي أي تطبيق: دوس «حمّل التطبيق» في الشريط اللي فوق. على آيفون من Safari: زرار المشاركة، وبعدين «إضافة إلى الشاشة الرئيسية».' }
  },
  transport: {
    all: {
      text: 'النقل بيتحسب لوحده مع كل طلب، والمورد ما بيحددوش. الفلوس دي كلها للسواق، والمقاول بيدفعهاله مباشرة:',
      steps: [
        'وزن الطلب بالطن من الكمية والوحدة.',
        'المسافة بين المخزن والموقع على الطريق.',
        'لكل عربية سعر ثابت + سعر لكل كيلو، وفيه أقل سعر للنقلة.',
        'الموقع بيجرب كل العربيات وياخد الأرخص، والسعر بيتثبت على الطلب وقت ما تطلب.'
      ]
    }
  },
  stock: {
    contractor: { text: 'جنب كل عرض مكتوب المتاح في مخزن المورد. «نفد» يعني الرصيد خلص ومينفعش يتطلب لحد ما المورد يزوّده، ومش هتقدر تطلب أكتر من المتاح.' },
    supplier: {
      text: 'كل عرض ليه رصيد في المخزن. الطلبات المفتوحة بتحجز كميتها، ولما الطلب يتسلم الكمية اللي وصلت بتتخصم لوحدها:',
      steps: ['من «مخازني» أو «عروضي» دوس «عدّل الرصيد».', '«بضاعة دخلت» بتزوّد الرصيد، و«جرد» بيكتب الرقم الفعلي.', 'لو الرصيد خلص العرض بيظهر «نفد» للمقاولين.'],
      links: [{ label: 'مخازني', to: '/supplier/warehouses' }]
    }
  },
  tracking: {
    contractor: { text: 'افتح الطلب وهتلاقي «رحلة الطلب»: العربية بين المخزن والموقع، ومكان السواق على الخريطة أول ما يحمّل، والصفحة بتتحدث كل ٣٠ ثانية. الاستلام بيتفتح بعد ما السواق يحمّل ويتحرك.', links: [{ label: 'طلباتي', to: '/contractor/orders' }] },
    supplier: { text: 'من صفحة الطلب تقدر تختار سواق أو تبعته لكل السواقين. أول ما السواق يقبل مينفعش تغيّره، وتقدر تتابع مكانه في «رحلة الطلب».', links: [{ label: 'الطلبات', to: '/supplier/orders' }] }
  },
  boq: {
    contractor: { text: 'صوّر المقايسة أو ارفع ملف الإكسل، ووصلة بتطلّعلك المنتجات والكميات وأرخص الموردين، وتقدر تحطها كلها في السلة مرة واحدة.', links: [{ label: 'ارفع مقايسة', to: '/contractor/boq' }] },
    supplier: { text: 'المقايسة دي للمقاولين: بيرفعوها ويطلع منها طلبات بأرخص العروض. كل ما أسعارك أحسن ورصيدك مكتوب، طلباتك من المقايسات بتزيد.' }
  },
  warehouses: {
    supplier: { text: 'من «مخازني» تضيف مخازنك بمكانها على الخريطة، وكل عرض بيبقى من مخزن معيّن، والنقل بيتحسب من المخزن ده. وهناك كمان تحليل كل مخزن والناقص منه.', links: [{ label: 'مخازني', to: '/supplier/warehouses' }] },
    contractor: { text: 'كل عرض من مخزن معيّن عند المورد، والمسافة والنقل بيتحسبوا من المخزن ده لموقعك.' }
  },
  pickDriver: {
    supplier: { text: 'أول ما تأكد الطلب بيتعرض لكل السواقين اللي عربيتهم مناسبة. ولو عايز سواق معيّن، من صفحة الطلب دوس «اختار سواق». بعد ما السواق يقبل مينفعش تغيّره.', links: [{ label: 'الطلبات', to: '/supplier/orders' }] }
  },
  support: {
    all: { text: 'لو عندك مشكلة في طلب أو حساب، كلّم إدارة وصلة. ولو المشكلة مع طلب، الأفضل تتواصل مع الطرف التاني من رقمه اللي في تفاصيل الطلب.' }
  }
};

function faqAnswer(topic, role) {
  const entry = FAQ[topic];
  if (!entry) return null;
  const answer = entry[role] || entry.all || entry.contractor;
  return {
    text: answer.text,
    blocks: [
      ...(answer.steps ? [{ type: 'steps', steps: answer.steps }] : []),
      ...(answer.links ? [{ type: 'links', links: answer.links }] : [])
    ],
    chips: chipsFor(role).filter((chip) => !chip.includes(topicHint(topic))).slice(0, 5)
  };
}

function topicHint(topic) {
  return { order: 'أطلب', delivery: 'الاستلام', shortage: 'العجز', payment: 'أدفع', addOffer: 'أضيف', confirmOrder: 'أأكد الطلب', returns: 'بايظة', late: 'اتأخر', editOffer: 'السعر', offerHidden: 'ظاهر', changeLocation: 'مكان' }[topic] || '\u0000';
}

async function loadCatalog() {
  const items = await MasterItem.find().populate('category', 'name').lean();
  return items.map((item) => ({
    id: item._id.toString(),
    name: item.name,
    unit: item.defaultUnit,
    categoryId: item.category?._id?.toString() || '',
    categoryName: item.category?.name || ''
  }));
}

/** Approved, active offers from approved suppliers for the given items. */
async function offersForItems(itemIds, user) {
  if (itemIds.length === 0) return new Map();
  const offers = await Offer.find({ masterItem: { $in: itemIds }, status: 'approved', active: true, stock: { $ne: null } })
    .populate('masterItem', 'name')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address status location founder')
    .lean();
  const origin = user.location ? fromPoint(user.location) : null;
  const byItem = new Map();
  for (const offer of offers) {
    if (!offer.supplier || offer.supplier.status !== 'approved' || !offer.masterItem) continue;
    const extra = {};
    const from = fromPoint(offer.location) || (offer.supplier.location ? fromPoint(offer.supplier.location) : null);
    if (origin && from) {
      extra.distanceKm = roundKm(haversineKm(origin, from));
    }
    const serialized = serializeOffer(offer, extra);
    const key = offer.masterItem._id.toString();
    if (!byItem.has(key)) byItem.set(key, []);
    byItem.get(key).push(serialized);
  }
  for (const list of byItem.values()) list.sort((a, b) => a.price - b.price);
  return byItem;
}

async function productAnswer(items, user, { title, intro, qty }) {
  const byItem = await offersForItems(items.map((i) => i.id), user);
  const role = user.role;

  if (role === 'supplier') {
    const rows = items.map((item) => {
      const offers = byItem.get(item.id) || [];
      const prices = offers.map((o) => o.price);
      return {
        item,
        offerCount: offers.length,
        minPrice: prices.length ? Math.min(...prices) : null,
        avgPrice: prices.length ? roundMoney(prices.reduce((s, p) => s + p, 0) / prices.length) : null
      };
    });
    return {
      text: intro || 'دي المنتجات اللي لقيتها في الكتالوج، ومعاها أسعار السوق دلوقتي:',
      blocks: [{ type: 'market', title, rows }],
      chips: ['سعري فين من السوق؟', 'إزاي أضيف عرض؟']
    };
  }

  const groups = items.map((item) => ({ item, offers: (byItem.get(item.id) || []).slice(0, 3), total: (byItem.get(item.id) || []).length }));
  const withOffers = groups.filter((g) => g.total > 0).length;
  let text = intro || (qty ? `دي العروض لكمية ${formatQuantity(qty)}، ومعاها الإجمالي (من غير النقل):` : 'دي العروض اللي لقيتها، مترتبة من الأرخص:');
  if (withOffers === 0) {
    text = 'لقيت المنتجات دي في الكتالوج، بس مفيش موردين عارضينها دلوقتي. جرّب تاني بعدين أو اسأل عن منتج تاني.';
  }
  return {
    text,
    blocks: [{ type: 'offers', title, groups, hasLocation: Boolean(user.location), qty: qty || null }],
    chips: ['النقل بيتحسب إزاي؟', 'إزاي أطلب؟', 'حالة طلباتي']
  };
}

async function ordersAnswer(user, { onlyPending = false } = {}) {
  const filter = user.role === 'supplier' ? { supplier: user._id } : user.role === 'contractor' ? { contractor: user._id } : {};
  if (onlyPending) filter.status = 'pending';
  const orders = await Order.find(filter)
    .populate('supplier', 'name company founder')
    .populate('contractor', 'name company')
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();

  if (orders.length === 0) {
    return {
      text: onlyPending ? 'مفيش طلبات جديدة مستنية ردك دلوقتي.' : 'معندكش طلبات لسه.',
      blocks:
        user.role === 'contractor'
          ? [{ type: 'links', links: [{ label: 'تصفح العروض', to: '/contractor/browse' }] }]
          : [{ type: 'links', links: [{ label: 'عروضي', to: '/supplier/offers' }] }],
      chips: chipsFor(user.role).slice(0, 3)
    };
  }

  const rows = orders.map((order) => {
    const other = user.role === 'supplier' ? order.contractor : order.supplier;
    return {
      id: order._id.toString(),
      itemName: order.itemName,
      qtyText: orderLines(order).length > 1 ? `${formatQuantity(orderLines(order).length)} منتجات` : `${formatQuantity(order.quantity)} ${order.unit}`,
      status: order.status,
      statusLabel:
        order.status === 'confirmed' && order.dispatch?.state === 'picked_up'
          ? 'السواق في الطريق'
          : order.status === 'confirmed' && order.dispatch?.state === 'accepted'
            ? 'السواق رايح يحمّل'
            : order.status === 'confirmed'
              ? 'متأكد، مستني سواق'
              : STATUS_LABELS[order.status],
      total: order.status === 'completed' ? order.finalInvoice : order.originalTotal,
      counterpart: other ? other.company || other.name : '',
      expectedDelivery: order.status === 'confirmed' ? order.expectedDelivery : null,
      link: `/orders/${order._id}`
    };
  });
  const pending = rows.filter((r) => r.status === 'pending').length;
  const onTheWay = rows.filter((r) => r.status === 'confirmed').length;
  let text = onlyPending ? `عندك ${rows.length} طلب مستني ردك:` : 'آخر طلباتك:';
  if (!onlyPending && user.role === 'contractor' && onTheWay) text = `آخر طلباتك (منهم ${onTheWay} في الطريق، أكّد الاستلام أول ما يوصلوا):`;
  if (!onlyPending && user.role === 'supplier' && pending) text = `آخر الطلبات (منهم ${pending} مستني تأكيدك):`;
  return {
    text,
    blocks: [{ type: 'orders', orders: rows }, { type: 'links', links: [{ label: 'كل الطلبات', to: user.role === 'supplier' ? '/supplier/orders' : user.role === 'contractor' ? '/contractor/orders' : '/admin/orders' }] }],
    chips: user.role === 'supplier' ? ['إزاي أأكد الطلب؟', 'إزاي أختار سواق؟', 'إيه اللي قرب يخلص؟'] : ['السواق فين؟', 'إزاي أأكد الاستلام؟', 'المورد اتأخر']
  };
}

async function pricePositionAnswer(user) {
  const mine = await Offer.find({ supplier: user._id, status: 'approved', active: true }).populate('masterItem', 'name').lean();
  if (mine.length === 0) {
    return {
      text: 'معندكش عروض معتمدة لسه علشان أقارنها بالسوق. ضيف عرض، وبعد موافقة الإدارة اسألني تاني.',
      blocks: [{ type: 'links', links: [{ label: 'ضيف عرض', to: '/supplier/offers' }] }],
      chips: ['إزاي أضيف عرض؟']
    };
  }
  const itemIds = [...new Set(mine.map((o) => o.masterItem?._id?.toString()).filter(Boolean))];
  const approvedSuppliers = await User.find({ role: 'supplier', status: 'approved' }).distinct('_id');
  const market = await Offer.find({ masterItem: { $in: itemIds }, status: 'approved', active: true, supplier: { $in: approvedSuppliers } }).lean();

  const rows = mine
    .filter((o) => o.masterItem)
    .map((offer) => {
      const peers = market.filter((m) => m.masterItem.toString() === offer.masterItem._id.toString());
      const prices = peers.map((p) => p.price).sort((a, b) => a - b);
      const rank = prices.findIndex((p) => p >= offer.price) + 1 || prices.length;
      return {
        itemName: offer.masterItem.name,
        classType: offer.classType,
        unit: offer.unit,
        myPrice: offer.price,
        minPrice: prices[0],
        avgPrice: roundMoney(prices.reduce((s, p) => s + p, 0) / prices.length),
        rank,
        total: prices.length
      };
    })
    .sort((a, b) => b.total - a.total);

  const cheapestCount = rows.filter((r) => r.rank === 1 && r.total > 1).length;
  return {
    text: cheapestCount
      ? `إنت الأرخص في ${cheapestCount} منتج. دي مقارنة أسعارك بالسوق:`
      : 'دي مقارنة أسعارك بباقي الموردين على نفس المنتجات:',
    blocks: [{ type: 'pricePosition', rows }],
    chips: ['طلبات جديدة', 'إزاي أضيف عرض؟']
  };
}

function welcome(user) {
  const name = user.name ? user.name.split(' ')[0] : '';
  const text =
    user.role === 'supplier'
      ? `أهلًا ${name}! أنا مساعد وصلة. أقدر أقارن أسعارك بالسوق، وأوريك الطلبات الجديدة، وأشرحلك أي حاجة في الموقع.`
      : `أهلًا ${name}! أنا مساعد وصلة. اكتب اسم أي منتج وأنا أجيبلك أرخص العروض، أو قولي بتشتغل في إيه (حمام، مطبخ، كهرباء…) وأقولك هتحتاج إيه.`;
  return { text, blocks: [], chips: [], menu: menuFor(user.role) };
}

/** Main entry: returns { text, blocks, chips }. */
export async function answer(user, message) {
  const { intent, topic, bundle } = detectIntent(message, user.role);

  if (intent === 'greeting') return welcome(user);
  if (intent === 'menu') {
    return {
      text:
        user.role === 'supplier'
          ? 'أقدر أساعدك في: مقارنة أسعارك بالسوق، والطلبات الجديدة، وإضافة العروض وتعديلها، والتأكيد والتسليم، والعجز والفواتير، وبيانات حسابك. اختار سؤال أو اكتب سؤالك:'
          : 'أقدر أساعدك في: البحث عن منتج وأرخص سعر، وإيه اللي هتحتاجه لشغلانة معينة، ومتابعة طلباتك، وإزاي تطلب وتستلم وتدفع، والعجز والمرتجعات. اختار سؤال أو اكتب سؤالك:',
      blocks: [],
      chips: [],
      menu: menuFor(user.role)
    };
  }
  if (intent === 'faq') return faqAnswer(topic, user.role) || welcome(user);
  if (intent === 'orders') return ordersAnswer(user);
  if (intent === 'supplierNew') return ordersAnswer(user, { onlyPending: true });
  if (intent === 'pricePosition') return pricePositionAnswer(user);
  if (intent === 'stockStatus') return stockAnswer(user);

  const wanted = parseQuantity(message);

  const catalog = await loadCatalog();

  if (intent === 'bundle') {
    const info = BUNDLES.find((b) => b.id === bundle);
    const items = itemsForBundle(catalog, bundle).slice(0, 8);
    if (items.length) {
      return productAnswer(items, user, {
        title: info.title,
        intro: `لـ${info.title} غالبًا هتحتاج المنتجات دي (من الكتالوج):`
      });
    }
  }

  const matches = scoreItems(catalog, wanted ? wanted.rest : message).slice(0, 4);
  if (matches.length) return productAnswer(matches, user, { title: 'نتايج البحث', qty: wanted?.qty });

  // No product matched: fall back to a work bundle or FAQ topic the message mentioned.
  if (bundle) {
    const info = BUNDLES.find((b) => b.id === bundle);
    const items = itemsForBundle(catalog, bundle).slice(0, 8);
    if (items.length) return productAnswer(items, user, { title: info.title, intro: `لـ${info.title} غالبًا هتحتاج المنتجات دي (من الكتالوج):` });
  }
  if (topic) {
    const faq = faqAnswer(topic, user.role);
    if (faq) return faq;
  }

  return {
    text: 'معلش، مفهمتش قصدك. جرّب تكتب اسم منتج زي «حديد 16» أو «أسمنت»، أو اختار سؤال من دول:',
    blocks: [],
    chips: [],
    menu: menuFor(user.role)
  };
}

/** "10 طن حديد 16" → { qty: 10, rest: "حديد 16" }. A number followed by a unit word. */
function parseQuantity(message) {
  const text = String(message || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.');
  const m = text.match(/(\d+(?:\.\d+)?)\s*(طن|شكاره|شكارة|شكاير|متر|م3|م٣|م2|م٢|كيلو|كجم|قطعه|قطعة|طوبه|طوبة|الف|ألف|لتر|عبوه|عبوة|كيس|علبه|علبة)/);
  if (!m) return null;
  let qty = Number(m[1]);
  if (/الف|ألف/.test(m[2])) qty *= 1000;
  if (!(qty > 0)) return null;
  return { qty, rest: text.replace(m[0], ' ').trim() || text };
}

/** Supplier: what's out of stock, running low, or has no stock written. */
async function stockAnswer(user) {
  const offers = await Offer.find({ supplier: user._id, status: { $ne: 'rejected' } }).populate('masterItem', 'name').lean();
  const rows = offers
    .map((o) => {
      const set = o.stock !== null && o.stock !== undefined;
      const available = set ? Math.max(0, o.stock - (o.reserved || 0)) : null;
      const low = set && o.stockIn > 0 && available / o.stockIn <= 0.15;
      return { name: o.masterItem?.name || 'منتج', classType: o.classType, unit: o.unit, available, state: !set ? 'none' : available <= 0 ? 'out' : low ? 'low' : 'ok' };
    })
    .filter((r) => r.state !== 'ok');
  if (!rows.length) {
    return {
      text: offers.length ? 'كل عروضك رصيدها كويس، مفيش حاجة خلصت أو قربت تخلص.' : 'معندكش عروض لسه.',
      blocks: [{ type: 'links', links: [{ label: 'مخازني', to: '/supplier/warehouses' }] }],
      chips: ['إزاي أزود الرصيد؟', 'سعري فين من السوق؟']
    };
  }
  const label = { none: 'مالوش رصيد', out: 'نفد', low: 'قرب يخلص' };
  return {
    text: `فيه ${formatQuantity(rows.length)} منتج محتاج رصيد:`,
    blocks: [
      { type: 'steps', steps: rows.slice(0, 10).map((r) => `${r.name} (${r.classType}): ${label[r.state]}${r.state === 'low' ? `، فاضل ${formatQuantity(r.available)} ${r.unit}` : ''}`) },
      { type: 'links', links: [{ label: 'زوّد الرصيد من مخازني', to: '/supplier/warehouses' }] }
    ],
    chips: ['إزاي أزود الرصيد؟', 'طلبات جديدة']
  };
}
