import { MasterItem, Offer } from '../models/index.js';
import { normalizeArabic, stem, STOPWORDS } from './assistantNlp.js';
import { fromPoint, haversineKm, roundKm } from '../utils/geo.js';
import { lineTotal, roundMoney } from '../utils/money.js';

/**
 * Bill of quantities (مقايسة): match free-text lines to catalog items, then
 * price them from approved offers in three ways (cheapest, fewest
 * suppliers, nearest). Prices are the suppliers' current approved prices;
 * nothing here creates orders.
 */

export const MAX_LINES = 300;

// Words that describe the line but never identify the product.
const NOISE = new Set(['نوع', 'مقاس', 'قطر', 'سمك', 'لون', 'ماركه', 'موديل', 'توريد', 'بند', 'عدد', 'كميه', 'ملم', 'مم', 'مللي', 'ملي', 'مليمتر', 'سم', 'سنتي', 'متر', 'م'].map(normalizeArabic));

/** Splits "12مم" → "12 مم", drops punctuation, stems, removes noise. */
export function boqTokens(text) {
  return normalizeArabic(String(text || '').replace(/(\d)([^\d\s.])/g, '$1 $2').replace(/([^\d\s.])(\d)/g, '$1 $2'))
    .split(' ')
    .filter(Boolean)
    .map(stem)
    .filter((t) => (t.length > 1 || /\d/.test(t)) && !STOPWORDS.has(t) && !NOISE.has(t));
}

function scoreItem(qWords, qNumbers, item) {
  const name = normalizeArabic(item.name);
  const tokens = item._tokens;
  let score = 0;
  let hits = 0;
  for (const q of qWords) {
    let s = 0;
    if (tokens.includes(q)) s = 4;
    else if (q.length >= 3 && name.includes(q)) s = 3;
    else if (q.length >= 3 && tokens.some((t) => t.length >= 3 && (t.startsWith(q) || q.startsWith(t)))) s = 2;
    if (s) hits += 1;
    score += s;
  }
  if (score > 0) {
    for (const n of qNumbers) {
      if (tokens.includes(n) || name.split(/[^\d.]+/).includes(n)) score += 3;
      else score -= 2;
    }
    // Item words the query didn't mention make the match a little less sure.
    const extra = tokens.filter((t) => !/\d/.test(t) && !qWords.some((q) => t === q || (q.length >= 3 && (t.startsWith(q) || q.startsWith(t))))).length;
    score -= Math.min(extra, 3) * 0.5;
  }
  return { score, coverage: qWords.length ? hits / qWords.length : 0 };
}

/** Pure matcher, exported for tests. items: [{ _id, name, defaultUnit, categoryName }] */
export function matchLine(text, items) {
  const q = boqTokens(text);
  const qNumbers = q.filter((t) => /\d/.test(t));
  const qWords = q.filter((t) => !/\d/.test(t));
  if (!qWords.length) return { confidence: 'none', best: null, alternatives: [] };
  const ranked = items
    .map((item) => ({ item, ...scoreItem(qWords, qNumbers, item) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length);
  if (!ranked.length) return { confidence: 'none', best: null, alternatives: [] };
  const [top, second] = ranked;
  const clearWinner = !second || top.score - second.score >= 2;
  const confidence = top.coverage >= 0.6 && top.score >= 4 && clearWinner ? 'high' : 'medium';
  return { confidence, best: top.item, alternatives: ranked.slice(confidence === 'high' ? 1 : 0, 4).map((r) => r.item) };
}

const itemOut = (item) =>
  item ? { id: item._id.toString(), name: item.name, unit: item.defaultUnit, categoryName: item.categoryName || '' } : null;

export async function matchBoq(lines) {
  const items = await MasterItem.find().populate('category', 'name').lean();
  items.forEach((it) => {
    it.categoryName = it.category?.name || '';
    it._tokens = boqTokens(it.name);
  });
  return lines.map((line, index) => {
    const m = matchLine(line.name, items);
    return {
      index,
      text: line.name,
      quantity: line.quantity,
      unit: line.unit || '',
      note: line.note || '',
      confidence: m.confidence,
      match: itemOut(m.best),
      alternatives: m.alternatives.map(itemOut)
    };
  });
}

/**
 * Prices matched lines three ways. lines: [{ masterItemId, quantity, text }]
 * location (optional): { lat, lng } of the project site.
 */
export async function priceBoq(lines, { location, classType } = {}) {
  const ids = [...new Set(lines.map((l) => l.masterItemId))];
  const offerFilter = { masterItem: { $in: ids }, status: 'approved', active: true };
  if (classType) offerFilter.classType = classType;
  const offers = (
    await Offer.find(offerFilter)
      .populate('supplier', 'name company status location address rating founder')
      .populate('masterItem', 'name defaultUnit')
      .lean()
  ).filter((o) => o.supplier && o.supplier.status === 'approved' && o.masterItem);

  const byItem = new Map();
  offers.forEach((o) => {
    const key = o.masterItem._id.toString();
    if (!byItem.has(key)) byItem.set(key, []);
    byItem.get(key).push(o);
  });

  const site = location && Number.isFinite(location.lat) ? location : null;
  const distanceOf = (o) => {
    const p = fromPoint(o.location) || fromPoint(o.supplier.location);
    return site && p ? haversineKm(site, p) : null;
  };

  const pick = (line, offer) => ({
    masterItemId: line.masterItemId,
    text: line.text || '',
    itemName: offer.masterItem.name,
    quantity: line.quantity,
    unit: offer.unit,
    unitPrice: offer.price,
    total: lineTotal(offer.price, line.quantity),
    offerId: offer._id.toString(),
    warehouse: offer.warehouse ? { id: offer.warehouse.toString(), name: offer.warehouseName || '' } : null,
    classType: offer.classType,
    material: offer.material || '',
    supplier: {
      id: offer.supplier._id.toString(),
      name: offer.supplier.name,
      company: offer.supplier.company || '',
      rating: offer.supplier.rating?.score ?? null,
      founder: Boolean(offer.supplier.founder)
    },
    distanceKm: distanceOf(offer) === null ? null : roundKm(distanceOf(offer))
  });

  const missing = lines.filter((l) => !byItem.has(l.masterItemId)).map((l) => ({ masterItemId: l.masterItemId, text: l.text || '' }));
  const available = lines.filter((l) => byItem.has(l.masterItemId));
  // Same price: the nearer supplier wins (when a site is set).
  const cheapest = (list) => [...list].sort((a, b) => a.price - b.price || (distanceOf(a) ?? Infinity) - (distanceOf(b) ?? Infinity))[0];

  // 1) Cheapest: every line from its cheapest offer.
  const cheapestLines = available.map((l) => pick(l, cheapest(byItem.get(l.masterItemId))));

  // 2) Fewest suppliers, then the lowest real total (price × quantity).
  //    Each supplier's best price per line (several classes of the same item
  //    count once). Up to 14 candidate suppliers every combination is tried,
  //    smallest first, so the result is exact; beyond that a greedy cover.
  const bestPrice = new Map(); // supplierId -> Map(itemId -> lowest price)
  available.forEach((l) =>
    byItem.get(l.masterItemId).forEach((o) => {
      const sid = o.supplier._id.toString();
      if (!bestPrice.has(sid)) bestPrice.set(sid, new Map());
      const m = bestPrice.get(sid);
      if (!m.has(l.masterItemId) || o.price < m.get(l.masterItemId)) m.set(l.masterItemId, o.price);
    })
  );
  const candidates = [...bestPrice.keys()];
  const costWith = (set) => {
    let total = 0;
    for (const l of available) {
      let best = Infinity;
      for (const sid of set) {
        const p = bestPrice.get(sid).get(l.masterItemId);
        if (p !== undefined && p < best) best = p;
      }
      if (best === Infinity) return Infinity;
      total += best * l.quantity;
    }
    return total;
  };
  let chosenList = [];
  if (available.length && candidates.length <= 14) {
    let bestCost = Infinity;
    const combo = (start, size, acc) => {
      if (acc.length === size) {
        const cost = costWith(acc);
        if (cost < bestCost) {
          bestCost = cost;
          chosenList = [...acc];
        }
        return;
      }
      for (let i = start; i < candidates.length; i += 1) {
        acc.push(candidates[i]);
        combo(i + 1, size, acc);
        acc.pop();
      }
    };
    for (let size = 1; size <= candidates.length && bestCost === Infinity; size += 1) combo(0, size, []);
  } else if (available.length) {
    let uncovered = available.map((l) => l.masterItemId);
    while (uncovered.length) {
      let best = null;
      for (const sid of candidates) {
        if (chosenList.includes(sid)) continue;
        const prices = bestPrice.get(sid);
        const covered = uncovered.filter((id) => prices.has(id));
        if (!covered.length) continue;
        const cost = covered.reduce((sum, id) => sum + prices.get(id) * available.find((l) => l.masterItemId === id).quantity, 0);
        if (!best || covered.length > best.count || (covered.length === best.count && cost < best.cost)) best = { sid, count: covered.length, cost };
      }
      if (!best) break;
      chosenList.push(best.sid);
      uncovered = uncovered.filter((id) => !bestPrice.get(best.sid).has(id));
    }
  }
  const chosen = new Set(chosenList);
  const fewestLines = available.map((l) =>
    pick(l, cheapest(byItem.get(l.masterItemId).filter((o) => chosen.has(o.supplier._id.toString()))))
  );

  // 3) Nearest: each line from the closest supplier that has it (needs a site).
  const nearestLines = site
    ? available.map((l) => {
        const list = byItem.get(l.masterItemId).map((o) => ({ o, d: distanceOf(o) ?? Infinity }));
        list.sort((a, b) => a.d - b.d || a.o.price - b.o.price);
        return pick(l, list[0].o);
      })
    : null;

  const summarize = (id, title, description, planLines) => {
    if (!planLines) return null;
    const suppliers = [...new Set(planLines.map((l) => l.supplier.id))];
    const distances = planLines.map((l) => l.distanceKm).filter((d) => d !== null);
    return {
      id,
      title,
      description,
      total: roundMoney(planLines.reduce((s, l) => s + l.total, 0)),
      supplierCount: suppliers.length,
      maxDistanceKm: distances.length ? Math.max(...distances) : null,
      lines: planLines
    };
  };

  return {
    plans: [
      summarize('cheapest', 'الأرخص', 'كل بند من أرخص مورد عنده، حتى لو من كذا مورد.', cheapestLines),
      summarize('fewest', 'أقل عدد موردين', 'أقل عدد موردين يغطوا البنود، عشان تستلم من عربيات أقل.', fewestLines),
      summarize('nearest', 'الأقرب للموقع', 'كل بند من أقرب مورد لموقع المشروع.', nearestLines)
    ].filter(Boolean),
    missing,
    offersConsidered: offers.length
  };
}
