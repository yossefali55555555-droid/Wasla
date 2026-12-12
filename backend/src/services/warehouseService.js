import { Offer, User } from '../models/index.js';
import { fromPoint } from '../utils/geo.js';

/**
 * Suppliers' warehouses. Every offer belongs to one; distance, transport and
 * the driver's pickup are measured from it. Older offers without one fall
 * back to the supplier's own place.
 */

/** Where an offer's goods leave from ({lat,lng} or null). */
export function offerOrigin(offer, supplier = offer?.supplier) {
  return fromPoint(offer?.location) || fromPoint(supplier?.location) || null;
}

/** The supplier's warehouse (subdocument) by id, or his first one. */
export function pickWarehouse(supplier, warehouseId) {
  const list = supplier?.warehouses || [];
  if (warehouseId) return list.find((w) => String(w._id) === String(warehouseId)) || null;
  return list[0] || null;
}

/** Copy a warehouse onto an offer document. */
export function warehouseFields(w) {
  return { warehouse: w._id, warehouseName: w.name, location: w.location };
}

/**
 * One-time move to warehouses: each supplier with a place and no warehouse
 * gets "المخزن الرئيسي" there, and his offers are tied to it.
 */
export async function backfillWarehouses() {
  const suppliers = await User.find({ role: 'supplier', location: { $exists: true }, $or: [{ warehouses: { $exists: false } }, { warehouses: { $size: 0 } }] })
    .select('_id location address warehouses')
    .limit(500);
  for (const s of suppliers) {
    s.warehouses = [{ name: 'المخزن الرئيسي', address: s.address || '', location: s.location }];
    await s.save();
    const w = s.warehouses[0];
    await Offer.updateMany({ supplier: s._id, warehouse: { $exists: false } }, { $set: warehouseFields(w) });
  }
}
