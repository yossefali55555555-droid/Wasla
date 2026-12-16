// Display helpers. Numbers use Arabic-Egyptian formatting; dates use Cairo time.

const moneyFormatter = new Intl.NumberFormat('ar-EG', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const qtyFormatter = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 3 });
const kmFormatter = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 });

// Plain text (toasts, WhatsApp, aria labels) keeps the standard Arabic
// thousands mark: a space between Arabic digits would reverse the groups in
// right-to-left text. On screen, amounts use the <Money> component instead.
const withClearGroups = (formatter, value) => formatter.format(value);

export function formatMoney(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${withClearGroups(moneyFormatter, Number(value))} ج.م`;
}

export function formatQty(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return withClearGroups(qtyFormatter, Number(value));
}

export function formatKm(value) {
  if (value === null || value === undefined) return '';
  return `${withClearGroups(kmFormatter, Number(value))} كم من موقعك`;
}

export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('ar-EG', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

export function formatDateLong(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('ar-EG', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

export function timeAgo(value) {
  if (!value) return '';
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return 'دلوقتي';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes === 1 ? 'من دقيقة' : minutes === 2 ? 'من دقيقتين' : `من ${minutes} دقايق`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? 'من ساعة' : hours === 2 ? 'من ساعتين' : `من ${hours} ساعات`;
  const days = Math.round(hours / 24);
  if (days < 30) return days === 1 ? 'امبارح' : days === 2 ? 'من يومين' : `من ${days} يوم`;
  return formatDateTime(value);
}

/** Display-only preview. The authoritative invoice is always computed by the server. */
export function previewTotal(unitPrice, quantity) {
  const piastres = Math.round(Number(unitPrice) * 100);
  const milli = Math.round(Number(quantity) * 1000);
  if (!Number.isFinite(piastres) || !Number.isFinite(milli)) return 0;
  return Math.round((piastres * milli) / 1000) / 100;
}

export const ORDER_STATUS_LABELS = {
  pending: 'مستني تأكيد المورد',
  confirmed: 'متأكد — في الطريق',
  completed: 'اتسلم',
  rejected: 'مرفوض'
};

export const ACCOUNT_STATUS_LABELS = {
  pending: 'تحت المراجعة',
  approved: 'مفعّل',
  rejected: 'مرفوض'
};

export const OFFER_STATUS_LABELS = {
  pending: 'مستني موافقة الإدارة',
  approved: 'معتمد',
  rejected: 'مرفوض'
};

export const ROLE_LABELS = {
  contractor: 'مقاول',
  customer: 'عميل',
  supplier: 'مورد',
  admin: 'أدمن',
  driver: 'سواق',
  staff: 'فريق وصلة'
};

export const BADGE_LABELS = {
  cheapest: 'الأرخص',
  priciest: 'الأغلى',
  nearest: 'الأقرب',
  bestValue: 'أفضل قيمة'
};

export function homePathFor(user) {
  if (!user) return '/login';
  if (user.status === 'pending') return '/pending';
  if (user.status === 'rejected') return '/rejected';
  if (user.role === 'admin') return '/admin';
  if (user.role === 'supplier') return '/supplier';
  if (user.role === 'driver') return '/driver';
  if (user.role === 'staff') return '/team';
  if (user.role === 'customer') return '/customer';
  return '/contractor';
}

/** "١٠ طن" for one-line orders, or each line "١٠ طن حديد، ٥ شيكارة أسمنت" for cart orders. */
export function linesText(order, field = 'quantity') {
  const items = order.items && order.items.length ? order.items : null;
  if (!items || items.length === 1) {
    const value = items ? items[0][field] : order[field];
    const unit = items ? items[0].unit : order.unit;
    return value === null || value === undefined ? '—' : `${formatQty(value)} ${unit}`;
  }
  return items
    .map((l) => (l[field] === null || l[field] === undefined ? `${l.itemName}` : `${formatQty(l[field])} ${l.unit} ${l.itemName}`))
    .join('، ');
}

/** Short quantity label for compact rows: "١٠ طن" or "٣ منتجات". */
export function qtyShort(order) {
  if (order.items && order.items.length > 1) return `${formatQty(order.items.length)} منتجات`;
  return `${formatQty(order.quantity ?? order.items?.[0]?.quantity)} ${order.unit ?? order.items?.[0]?.unit ?? ''}`;
}
