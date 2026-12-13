import { Offer, Order, StockMove } from '../models/index.js';
import { conflict } from '../utils/AppError.js';
import { roundQuantity, formatQuantity } from '../utils/money.js';

/** What can still be ordered: stock minus what open orders hold. null = no stock set. */
export function availableOf(offer) {
  if (offer?.stock === null || offer?.stock === undefined) return null;
  return Math.max(0, roundQuantity(offer.stock - (offer.reserved || 0)));
}

/** Quantity per offer in an order's lines (the same offer can't be counted twice). */
function perOffer(lines, key = 'quantity') {
  const m = new Map();
  for (const l of lines) {
    const id = String(l.offer);
    m.set(id, roundQuantity((m.get(id) || 0) + (l[key] ?? l.quantity ?? 0)));
  }
  return m;
}

/**
 * Holds the order's quantities from stock, all or nothing. Throws a clear
 * message with what's available when a line asks for more.
 * names: Map offerId → { name, unit }.
 */
export async function reserveStock(lines, names) {
  const done = [];
  for (const [id, qty] of perOffer(lines)) {
    const updated = await Offer.findOneAndUpdate(
      { _id: id, stock: { $ne: null }, $expr: { $gte: [{ $subtract: ['$stock', { $ifNull: ['$reserved', 0] }] }, qty] } },
      { $inc: { reserved: qty } },
      { new: true }
    );
    if (!updated) {
      await Promise.all(done.map(([d, q]) => release(d, q)));
      const current = await Offer.findById(id).select('stock reserved').lean();
      const info = names.get(id) || { name: 'منتج', unit: '' };
      const left = availableOf(current);
      if (left === null) throw conflict(`«${info.name}» لسه مالوش رصيد في المخزن ومينفعش يتطلب.`);
      if (left <= 0) throw conflict(`«${info.name}» نفد من المخزن.`);
      throw conflict(`المتاح من «${info.name}» ${formatQuantity(left)} ${info.unit} بس. قلّل الكمية وجرّب تاني.`);
    }
    done.push([id, qty]);
  }
}

function release(id, qty) {
  return Offer.updateOne({ _id: id }, [
    { $set: { reserved: { $max: [0, { $subtract: [{ $ifNull: ['$reserved', 0] }, qty] }] } } }
  ]);
}

/** Order rejected or cancelled: give the held quantities back. Runs once per order. */
export async function releaseOrderStock(order, { force = false } = {}) {
  if (!order?.stockReserved) return;
  // force: the order was never saved (its creation failed), just undo the hold.
  if (!force) {
    const claimed = await Order.findOneAndUpdate({ _id: order._id, stockReserved: true, stockSettled: false }, { $set: { stockSettled: true } });
    if (!claimed) return;
  }
  const lines = order.items?.length ? order.items : [{ offer: order.offer, quantity: order.quantity }];
  await Promise.all([...perOffer(lines)].map(([id, qty]) => release(id, qty)));
}

/**
 * Order delivered: the hold goes away and the delivered quantity leaves the
 * stock (a shortage stays in the warehouse). Runs once per order.
 */
export async function consumeOrderStock(order) {
  if (!order?.stockReserved) return;
  const claimed = await Order.findOneAndUpdate({ _id: order._id, stockReserved: true, stockSettled: false }, { $set: { stockSettled: true } });
  if (!claimed) return;
  const lines = order.items?.length ? order.items : [{ offer: order.offer, quantity: order.quantity, deliveredQuantity: order.deliveredQuantity }];
  const held = perOffer(lines);
  const delivered = perOffer(lines, 'deliveredQuantity');
  for (const [id, qty] of held) {
    const out = delivered.get(id) ?? qty;
    const updated = await Offer.findOneAndUpdate(
      { _id: id },
      [
        {
          $set: {
            reserved: { $max: [0, { $subtract: [{ $ifNull: ['$reserved', 0] }, qty] }] },
            stock: { $max: [0, { $subtract: [{ $ifNull: ['$stock', 0] }, out] }] }
          }
        }
      ],
      { new: true }
    ).populate('masterItem', 'name');
    if (updated) {
      // Shown as two moves: the whole order left the warehouse, then the
      // shortage (what the contractor didn't receive) came back to stock.
      const back = roundQuantity(Math.max(0, qty - out));
      const after = roundQuantity(updated.stock ?? 0);
      await logMove({ ...updated.toObject(), stock: roundQuantity(after - back), masterItem: updated.masterItem }, 'delivery', -qty, { order: order._id }).catch(() => null);
      if (back > 0) await logMove(updated, 'return', back, { order: order._id, note: 'عجز في التسليم رجع المخزن' }).catch(() => null);
    }
  }
}

export function logMove(offer, kind, change, extra = {}) {
  return StockMove.create({
    supplier: offer.supplier,
    offer: offer._id,
    warehouse: offer.warehouse,
    itemName: offer.masterItem?.name || '',
    classType: offer.classType,
    unit: offer.unit,
    kind,
    change: roundQuantity(change),
    balance: roundQuantity(offer.stock ?? 0),
    ...extra
  });
}

/**
 * Supplier changes an offer's stock.
 * mode 'add': goods came in (+quantity). mode 'set': counted the warehouse,
 * the stock is now exactly `quantity` (can't go below what open orders hold).
 */
export async function changeStock(offer, mode, quantity, note = '') {
  const q = roundQuantity(quantity);
  const before = offer.stock ?? null;
  if (mode === 'add') {
    const updated = await Offer.findOneAndUpdate(
      { _id: offer._id },
      [{ $set: { stock: { $add: [{ $ifNull: ['$stock', 0] }, q] }, stockIn: { $add: [{ $ifNull: ['$stockIn', 0] }, q] } } }],
      { new: true }
    ).populate('masterItem', 'name');
    await logMove(updated, before === null ? 'opening' : 'add', q, { note });
    return updated;
  }
  if (q < (offer.reserved || 0)) {
    throw conflict(`فيه ${formatQuantity(offer.reserved)} ${offer.unit} محجوزين لطلبات مفتوحة، فالرصيد مينفعش يبقى أقل من كده.`);
  }
  const change = roundQuantity(q - (before ?? 0));
  const updated = await Offer.findOneAndUpdate(
    { _id: offer._id },
    [{ $set: { stock: q, stockIn: { $max: [q, { $add: [{ $ifNull: ['$stockIn', 0] }, { $max: [0, change] }] }] } } }],
    { new: true }
  ).populate('masterItem', 'name');
  await logMove(updated, before === null ? 'opening' : 'adjust', change, { note });
  return updated;
}
