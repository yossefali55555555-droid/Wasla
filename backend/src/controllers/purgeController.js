import { Offer, Order, OrderMessage, Upload, Notification, User, StockMove, WaDraft } from '../models/index.js';
import { computeRating } from '../services/supplierRating.js';
import { badRequest } from '../utils/AppError.js';

/**
 * Admin "clean start": permanently delete every offer, or every order with
 * everything hanging off it (messages, delivery photos/signatures, order
 * notifications). Accounts and the catalog stay. The admin must type the exact
 * phrase, checked here, so a stray click can never wipe the data.
 */
export const PURGE_PHRASES = { offers: 'امسح كل العروض', orders: 'امسح كل الطلبات' };

export async function counts(req, res) {
  const [offers, pendingOffers, orders, messages, uploads] = await Promise.all([
    Offer.estimatedDocumentCount(),
    Offer.countDocuments({ status: 'pending' }),
    Order.estimatedDocumentCount(),
    OrderMessage.estimatedDocumentCount(),
    Upload.estimatedDocumentCount()
  ]);
  res.json({ offers, pendingOffers, orders, messages, uploads, phrases: PURGE_PHRASES });
}

const check = (req, what) => {
  const typed = String(req.body?.confirm || '').replace(/\s+/g, ' ').trim();
  if (typed !== PURGE_PHRASES[what]) throw badRequest(`اكتب «${PURGE_PHRASES[what]}» بالظبط عشان تأكد.`);
};

export async function purgeOffers(req, res) {
  check(req, 'offers');
  // Orders keep their own snapshot (item, unit, price), so they stay correct.
  const { deletedCount } = await Offer.deleteMany({});
  await Notification.deleteMany({ link: { $regex: '^/(admin/offers|supplier/offers|supplier/prices)' } });
  console.warn(`[purge] admin ${req.user._id} deleted all offers (${deletedCount}).`);
  res.json({ offers: deletedCount });
}

export async function purgeOrders(req, res) {
  check(req, 'orders');
  // Messages are immutable through the model; a full wipe goes straight to the collection.
  const messages = await OrderMessage.collection.deleteMany({});
  const uploads = await Upload.deleteMany({});
  const orders = await Order.deleteMany({});
  await Notification.deleteMany({ link: { $regex: '^/(orders|admin/orders|admin/shortages|supplier/orders|contractor/orders|driver)' } });
  // With no orders left every supplier and driver starts again with no rating.
  await User.updateMany({ role: 'supplier' }, { $set: { rating: computeRating([]) } });
  await User.updateMany({ role: 'driver' }, { $set: { 'driverRating.score': null, 'driverRating.count': 0, 'driverRating.deliveries': 0 } });
  // Nothing is held by an open order any more, and delivery moves point at deleted orders.
  await Offer.updateMany({ reserved: { $gt: 0 } }, { $set: { reserved: 0 } });
  await StockMove.deleteMany({ kind: 'delivery' });
  await WaDraft.updateMany({ orders: { $exists: true } }, { $unset: { orders: 1, usedAt: 1, usedBy: 1 } });
  console.warn(`[purge] admin ${req.user._id} deleted all orders (${orders.deletedCount}).`);
  res.json({ orders: orders.deletedCount, messages: messages.deletedCount, uploads: uploads.deletedCount });
}
