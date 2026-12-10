// How a supplier's transport and lead time read everywhere. Transport is
// always charged on top of the goods (never part of the goods invoice).
import { formatMoney, formatQty } from './format.js';

const DAY_TEXT = ['في نفس اليوم', 'بكرة', 'بعد يومين'];

export function leadTimeText(days) {
  if (days === null || days === undefined) return '';
  return DAY_TEXT[days] || `خلال ${formatQty(days)} أيام`;
}

/**
 * delivery: { fee, perKm, days } or null; estimate: number or null (needs the site).
 * Returns { lead, transport, known } short phrases.
 */
export function deliveryTexts(delivery, estimate = null) {
  if (!delivery) return { known: false, lead: '', transport: 'النقل بيحدده المورد مع تأكيد الطلب' };
  const lead = `يوصل ${leadTimeText(delivery.days)} من التأكيد`;
  let transport;
  if (!delivery.fee && !delivery.perKm) transport = 'النقل مجاني';
  else if (typeof estimate === 'number') transport = `النقل حوالي ${formatMoney(estimate)}`;
  else if (delivery.perKm) transport = `النقل ${formatMoney(delivery.fee)} + ${formatMoney(delivery.perKm)} للكيلو`;
  else transport = `النقل ${formatMoney(delivery.fee)} للطلب`;
  return { known: true, lead, transport };
}
