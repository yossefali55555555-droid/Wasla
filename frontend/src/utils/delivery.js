// Lead time (the supplier's) and transport (priced by Wasla per order from
// the load and the distance; paid to whoever delivers, outside the invoice).
import { formatQty } from './format.js';

const DAY_TEXT = ['في نفس اليوم', 'بكرة', 'بعد يومين'];

export function leadTimeText(days) {
  if (days === null || days === undefined) return '';
  return DAY_TEXT[days] || `خلال ${formatQty(days)} أيام`;
}

export const TRANSPORT_NOTE = 'النقل بتحسبه وصلة حسب الكمية والمسافة';

/** delivery: { days } or null. */
export function deliveryTexts(delivery) {
  if (!delivery) return { known: false, lead: '', transport: TRANSPORT_NOTE };
  return { known: true, lead: `يوصل ${leadTimeText(delivery.days)} من التأكيد`, transport: TRANSPORT_NOTE };
}

/** "جامبو × ٢ نقلة، ٩٫٥ طن، ١٨ كم" */
export function quoteDetails(q) {
  if (!q || q.amount === null || q.amount === undefined) return '';
  const parts = [q.trips > 1 ? `${q.vehicle} × ${formatQty(q.trips)} نقلات` : q.vehicle];
  if (q.weightTons) parts.push(`${formatQty(q.weightTons)} طن${q.weightKnown === false ? ' تقريبًا' : ''}`);
  if (q.distanceKm !== null && q.distanceKm !== undefined) parts.push(`${formatQty(q.distanceKm)} كم`);
  return parts.join('، ');
}
