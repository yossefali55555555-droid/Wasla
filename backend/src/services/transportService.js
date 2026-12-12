import { AppSetting } from '../models/index.js';
import { haversineKm, roundKm } from '../utils/geo.js';

/**
 * Wasla prices the transport of every order itself, the same way for every
 * supplier: weight → truck class and number of trips, road distance from the
 * supplier to the site, then the admin's rate table. The contractor pays it
 * to whoever delivers (a Wasla driver or the supplier's own truck). No cut.
 *
 * Rates are the admin's (AppSetting "transportRates"). The defaults below are
 * a starting estimate from the diesel price (20.50 EGP/L, March 2026), not
 * quoted market prices: the admin is expected to correct them.
 */

export const RATES_KEY = 'transportRates';

export const DEFAULT_RATES = {
  // Straight line to road distance.
  roadFactor: 1.3,
  // The per-km price covers the empty way back.
  vehicles: [
    { type: 'ربع نقل', maxTons: 1.5, base: 150, perKm: 9, min: 250 },
    { type: 'نص نقل', maxTons: 4, base: 200, perKm: 14, min: 350 },
    { type: 'نقل جامبو', maxTons: 8, base: 250, perKm: 24, min: 500 },
    { type: 'قلاب', maxTons: 20, base: 350, perKm: 32, min: 800, bulkOnly: true },
    { type: 'تريلا', maxTons: 30, base: 500, perKm: 40, min: 1200 }
  ]
};

let cache = { at: 0, rates: null };

export async function getRates() {
  if (cache.rates && Date.now() - cache.at < 60 * 1000) return cache.rates;
  const doc = await AppSetting.findOne({ key: RATES_KEY }).lean();
  const rates = doc?.value?.vehicles?.length ? doc.value : DEFAULT_RATES;
  cache = { at: Date.now(), rates };
  return rates;
}

export async function saveRates(rates) {
  await AppSetting.updateOne({ key: RATES_KEY }, { $set: { value: rates } }, { upsert: true });
  cache = { at: Date.now(), rates };
  return rates;
}

/**
 * Tons per unit from the unit's name (and the product name for "قطعة").
 * The admin can set an exact weight on any catalog product instead.
 */
export function defaultUnitTons(unit = '', itemName = '') {
  const u = String(unit).trim();
  if (/^طن/.test(u)) return 1;
  if (/كجم|كيلو/.test(u)) return 0.001;
  if (/شكار|شيكار|كيس/.test(u)) return 0.05;
  if (/ألف طوبة|الف طوبة|1000/.test(u)) return 2.7;
  if (/متر مكعب|م³|م3/.test(u)) return /زلط|سن/.test(itemName) ? 1.5 : 1.6;
  if (/متر مربع|م²|م2/.test(u)) return 0.025;
  if (/لتر/.test(u)) return 0.0012;
  if (/طوب/.test(u) || /طوب/.test(itemName)) return 0.0027;
  return null; // unknown: priced as the smallest truck, one trip
}

/** Tons for one order line. */
export function lineTons(line) {
  const per = typeof line.unitTons === 'number' && line.unitTons >= 0 ? line.unitTons : defaultUnitTons(line.unit, line.itemName);
  return per === null ? null : per * (Number(line.quantity) || 0);
}

/**
 * Prices a delivery. lines: [{ unit, itemName, quantity, unitTons? }];
 * from/to: { lat, lng }. Returns the cheapest truck plan.
 */
export function quoteTransport(rates, lines, from, to) {
  const tonsList = lines.map(lineTons);
  const weightKnown = tonsList.every((t) => t !== null);
  const weightTons = Math.round(tonsList.reduce((s, t) => s + (t || 0), 0) * 100) / 100;
  if (!from || !to) return null;
  const distanceKm = roundKm(haversineKm(from, to) * (Number(rates.roadFactor) || 1.3));

  // Tippers carry loose material only (sand, gravel: sold by the m³).
  const allBulk = lines.length > 0 && lines.every((l) => /متر مكعب|م³|م3/.test(String(l.unit || '')));
  const options = rates.vehicles
    .filter((v) => v.maxTons > 0 && (!v.bulkOnly || allBulk))
    .map((v) => {
      const trips = Math.max(1, Math.ceil(weightTons / v.maxTons - 1e-9));
      const perTrip = Math.max(v.min || 0, (v.base || 0) + (v.perKm || 0) * distanceKm);
      return { vehicle: v.type, trips, perTrip: Math.round(perTrip), amount: Math.round(perTrip * trips), maxTons: v.maxTons };
    })
    .sort((a, b) => a.amount - b.amount || a.trips - b.trips);
  const best = options[0];
  if (!best) return null;
  return { amount: best.amount, vehicle: best.vehicle, trips: best.trips, perTrip: best.perTrip, weightTons, weightKnown, distanceKm };
}
