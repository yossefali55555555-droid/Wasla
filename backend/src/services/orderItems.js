import { formatQuantity } from '../utils/money.js';

/**
 * Product lines of an order. Orders placed before the cart existed have no
 * `items`; they are presented (and converted at bootstrap) as one line whose
 * id is the order id, built from the legacy single-item fields.
 */
export function orderLines(order) {
  if (order.items && order.items.length > 0) return order.items;
  return [legacyLine(order)];
}

export function legacyLine(order) {
  return {
    _id: order._id,
    offer: order.offer,
    masterItemId: order.masterItemId,
    itemName: order.itemName,
    unit: order.unit,
    unitPrice: order.unitPrice,
    classType: order.classType,
    material: order.material || '',
    categoryName: order.categoryName || '',
    quantity: order.quantity,
    lineTotal: order.originalTotal,
    deliveredQuantity: order.deliveredQuantity,
    finalLine: order.finalInvoice,
    shortageQuantity: order.shortageQuantity || 0,
    shortageAmount: order.shortageAmount || 0
  };
}

/** Title shown in lists and notifications: "حديد تسليح" or "حديد تسليح و٢ منتجات تانية". */
export function orderTitle(lines) {
  if (lines.length <= 1) return lines[0]?.itemName || '';
  const rest = lines.length - 1;
  return rest === 1 ? `${lines[0].itemName} ومنتج تاني` : `${lines[0].itemName} و${formatQuantity(rest)} منتجات تانية`;
}

/** "١٠ طن حديد، ٥ شيكارة أسمنت" (first few lines). */
export function linesText(lines, { field = 'quantity', max = 4 } = {}) {
  const parts = lines.slice(0, max).map((l) => `${formatQuantity(l[field] ?? 0)} ${l.unit} ${l.itemName}`);
  if (lines.length > max) parts.push(`و${formatQuantity(lines.length - max)} غيرهم`);
  return parts.join('، ');
}

/** Lines delivered short: "حديد (عجز ٣ طن)". */
export function shortageText(lines, max = 4) {
  const short = lines.filter((l) => (l.shortageQuantity || 0) > 0);
  const parts = short.slice(0, max).map((l) => `${l.itemName} (عجز ${formatQuantity(l.shortageQuantity)} ${l.unit})`);
  if (short.length > max) parts.push(`و${formatQuantity(short.length - max)} غيرهم`);
  return parts.join('، ');
}
