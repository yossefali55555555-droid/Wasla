import { roundMoney } from '../utils/money.js';

/**
 * Builds the price comparison for a list of serialized offers.
 *
 * Grouping is by master catalog item. A group is "comparable" only when at
 * least two DIFFERENT suppliers offer that item. Non-comparable groups are still
 * returned with an Arabic explanation so the UI never hides the section.
 *
 * Badges (per offer id):
 *   cheapest   — lowest price in a comparable group (only if prices differ)
 *   priciest   — highest price in a comparable group (only if prices differ)
 *   nearest    — closest supplier in the group (only when location sorting is active)
 *   bestValue  — the nearest supplier among the offers that are NOT the cheapest
 *                (only when location sorting is active and the group is comparable)
 */
export function buildPriceAnalysis(offers, { locationActive = false } = {}) {
  const groups = new Map();
  for (const offer of offers) {
    const key = offer.masterItemId;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(offer);
  }

  const badges = {};
  const addBadge = (offerId, badge) => {
    if (!badges[offerId]) badges[offerId] = [];
    if (!badges[offerId].includes(badge)) badges[offerId].push(badge);
  };

  const items = [];

  for (const [masterItemId, groupOffers] of groups) {
    const first = groupOffers[0];
    const supplierIds = new Set(groupOffers.map((offer) => offer.supplier.id));
    const supplierLabel = (offer) => offer.supplier.company || offer.supplier.name;
    const comparable = supplierIds.size >= 2;

    const prices = groupOffers.map((offer) => offer.price);
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const average = roundMoney(prices.reduce((sum, value) => sum + value, 0) / prices.length);

    const byPriceAsc = [...groupOffers].sort((a, b) => a.price - b.price || (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
    const cheapest = byPriceAsc[0];
    const priciest = [...groupOffers].sort((a, b) => b.price - a.price || (a.distanceKm ?? 0) - (b.distanceKm ?? 0))[0];

    let reason = '';
    if (!comparable) {
      reason =
        groupOffers.length > 1
          ? 'كل العروض دي من نفس المورد، محتاجين موردين مختلفين على الأقل علشان نقارن.'
          : 'المنتج ده متاح من مورد واحد بس دلوقتي، فمش هينفع نقارن أسعاره.';
    } else if (minPrice === maxPrice) {
      reason = 'كل الموردين بيبيعوا المنتج ده بنفس السعر.';
    }

    if (comparable && minPrice !== maxPrice) {
      groupOffers.filter((offer) => offer.price === minPrice).forEach((offer) => addBadge(offer.id, 'cheapest'));
      groupOffers.filter((offer) => offer.price === maxPrice).forEach((offer) => addBadge(offer.id, 'priciest'));
    }

    let nearestOffer = null;
    let bestValueOffer = null;
    if (locationActive) {
      const withDistance = groupOffers.filter((offer) => typeof offer.distanceKm === 'number');
      if (withDistance.length > 0) {
        nearestOffer = [...withDistance].sort((a, b) => a.distanceKm - b.distanceKm || a.price - b.price)[0];
        addBadge(nearestOffer.id, 'nearest');
        if (comparable && minPrice !== maxPrice) {
          const notCheapest = withDistance.filter((offer) => offer.price > minPrice);
          if (notCheapest.length > 0) {
            bestValueOffer = notCheapest.sort((a, b) => a.distanceKm - b.distanceKm || a.price - b.price)[0];
            addBadge(bestValueOffer.id, 'bestValue');
          }
        }
      }
    }

    const summarize = (offer, price) => ({
      offerId: offer.id,
      supplierName: supplierLabel(offer),
      price
    });

    items.push({
      masterItemId,
      itemName: first.itemName,
      unit: first.unit,
      categoryName: first.categoryName,
      categoryIcon: first.categoryIcon,
      offerCount: groupOffers.length,
      supplierCount: supplierIds.size,
      comparable,
      reason,
      cheapest: summarize(cheapest, cheapest.price),
      priciest: summarize(priciest, priciest.price),
      average: {
        price: average,
        offerCount: groupOffers.length,
        supplierCount: supplierIds.size
      },
      nearest: nearestOffer ? { offerId: nearestOffer.id, supplierName: supplierLabel(nearestOffer), distanceKm: nearestOffer.distanceKm } : null,
      bestValue: bestValueOffer
        ? { offerId: bestValueOffer.id, supplierName: supplierLabel(bestValueOffer), price: bestValueOffer.price, distanceKm: bestValueOffer.distanceKm }
        : null,
      bars: byPriceAsc.map((offer) => ({
        offerId: offer.id,
        supplierName: supplierLabel(offer),
        classType: offer.classType,
        price: offer.price,
        percent: maxPrice > 0 ? Math.max(4, Math.round((offer.price / maxPrice) * 100)) : 0
      }))
    });
  }

  items.sort((a, b) => Number(b.comparable) - Number(a.comparable) || a.itemName.localeCompare(b.itemName, 'ar'));

  const comparableCount = items.filter((item) => item.comparable).length;
  let summaryMessage = '';
  if (offers.length === 0) {
    summaryMessage = 'مفيش عروض مطابقة للفلاتر دي، فمفيش حاجة نقارنها. جرّب توسّع البحث.';
  } else if (comparableCount === 0) {
    summaryMessage = 'المقارنة محتاجة منتج واحد على الأقل متاح من موردين اتنين أو أكتر. العروض الحالية كل منتج فيها من مورد واحد.';
  }

  return { items, badges, comparableCount, summaryMessage };
}
