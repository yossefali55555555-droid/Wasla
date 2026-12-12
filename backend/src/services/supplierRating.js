import { Order, User } from '../models/index.js';

/**
 * Automatic supplier rating, computed only from what Wasla records itself
 * (no reviews to fake): signed deliveries, shortages, delivery times and how
 * the supplier answers orders.
 *
 *   full deliveries   35%  completed orders delivered with no shortage
 *   delivered value   25%  Σ final invoices ÷ Σ ordered value
 *   on time           25%  delivered by the promised time (+3h grace)
 *   acceptance        15%  confirmed ÷ (confirmed + rejected)
 *
 * score = 1 + 4 × weighted share, shown out of 5. A supplier needs
 * MIN_COMPLETED completed orders before a score is shown.
 */
export const MIN_COMPLETED = 3;
export const ON_TIME_GRACE_MS = 3 * 60 * 60 * 1000;
const WEIGHTS = { fullDelivery: 0.35, fulfillment: 0.25, onTime: 0.25, acceptance: 0.15 };
const HISTORY_LIMIT = 500; // most recent decided orders

const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

/** Pure calculation, exported for tests. */
export function computeRating(orders) {
  const completed = orders.filter((o) => o.status === 'completed');
  const accepted = orders.filter((o) => o.status === 'completed' || o.status === 'confirmed');
  const decided = accepted.length + orders.filter((o) => o.status === 'rejected').length;

  const fullDeliveries = completed.filter((o) => !o.hasShortage).length;
  const orderedValue = completed.reduce((s, o) => s + (o.originalTotal || 0), 0);
  const deliveredValue = completed.reduce((s, o) => s + (o.finalInvoice || 0), 0);
  const timed = completed.filter((o) => o.expectedDelivery && o.deliveredAt);
  // On time = delivered on the agreed day or earlier; the hour within the day doesn't matter.
  const day = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const onTime = timed.filter((o) => day(o.deliveredAt) <= day(o.expectedDelivery)).length;

  const responseHours = accepted
    .filter((o) => o.confirmedAt && o.createdAt)
    .map((o) => (new Date(o.confirmedAt) - new Date(o.createdAt)) / 3600000)
    .sort((a, b) => a - b);
  const median = responseHours.length
    ? responseHours.length % 2
      ? responseHours[(responseHours.length - 1) / 2]
      : (responseHours[responseHours.length / 2 - 1] + responseHours[responseHours.length / 2]) / 2
    : null;

  const rates = {
    fullDeliveryRate: completed.length ? round(fullDeliveries / completed.length) : null,
    fulfillmentRate: orderedValue > 0 ? round(Math.min(1, deliveredValue / orderedValue)) : null,
    onTimeRate: timed.length ? round(onTime / timed.length) : null,
    acceptanceRate: decided ? round(accepted.length / decided) : null
  };

  let score = null;
  if (completed.length >= MIN_COMPLETED) {
    // Missing parts (e.g. no timed deliveries) are left out and the weights rescaled.
    const parts = [
      [WEIGHTS.fullDelivery, rates.fullDeliveryRate],
      [WEIGHTS.fulfillment, rates.fulfillmentRate],
      [WEIGHTS.onTime, rates.onTimeRate],
      [WEIGHTS.acceptance, rates.acceptanceRate]
    ].filter(([, v]) => v !== null);
    const weight = parts.reduce((s, [w]) => s + w, 0);
    const share = parts.reduce((s, [w, v]) => s + w * v, 0) / weight;
    score = Math.round((1 + 4 * share) * 10) / 10;
  }

  return {
    score,
    completedOrders: completed.length,
    shortageOrders: completed.length - fullDeliveries,
    decidedOrders: decided,
    ...rates,
    medianResponseHours: median === null ? null : round(median, 1),
    computedAt: new Date()
  };
}

/** Recomputes and stores one supplier's rating. Never throws. */
export async function refreshSupplierRating(supplierId) {
  try {
    // Contractor cancellations are not the supplier's doing, so they don't count.
    const orders = await Order.find({ supplier: supplierId, status: { $in: ['confirmed', 'completed', 'rejected'] }, cancelledBy: { $exists: false } })
      .sort({ createdAt: -1 })
      .limit(HISTORY_LIMIT)
      .select('status hasShortage originalTotal finalInvoice expectedDelivery deliveredAt confirmedAt createdAt')
      .lean();
    const rating = computeRating(orders);
    await User.updateOne({ _id: supplierId, role: 'supplier' }, { $set: { rating } });
    return rating;
  } catch (error) {
    console.error('[rating] could not refresh supplier rating:', error.message);
    return null;
  }
}

/** Suppliers that never had a rating computed (e.g. before this feature). */
export async function backfillSupplierRatings() {
  const suppliers = await User.find({ role: 'supplier', 'rating.computedAt': { $exists: false } }).select('_id').limit(300).lean();
  for (const { _id } of suppliers) await refreshSupplierRating(_id);
}

/** Public shape for offers, cart and dashboards. */
export function publicRating(rating) {
  if (!rating || !rating.computedAt) return { score: null, completedOrders: 0 };
  return {
    score: rating.score ?? null,
    completedOrders: rating.completedOrders || 0,
    fullDeliveryRate: rating.fullDeliveryRate ?? null,
    fulfillmentRate: rating.fulfillmentRate ?? null,
    onTimeRate: rating.onTimeRate ?? null,
    acceptanceRate: rating.acceptanceRate ?? null,
    medianResponseHours: rating.medianResponseHours ?? null
  };
}
