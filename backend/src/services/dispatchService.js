import { Order, User } from '../models/index.js';
import { notifyUser } from './notificationService.js';
import { fromPoint, haversineKm, roundKm } from '../utils/geo.js';
import { orderLines } from './orderItems.js';

/**
 * Drivers. A confirmed order goes to every driver by default ("open"); the
 * supplier or an admin can instead send it to one driver ("requested"). The
 * first driver to accept takes it. The order's four statuses never change here.
 */

export const DRIVER_SELECT = 'name phone vehicle driverRating driverAvailable status';

const dayText = (date) =>
  date ? new Date(date).toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' }) : 'مفيش ميعاد';

async function approvedDrivers(extra = {}) {
  return User.find({ role: 'driver', status: 'approved', ...extra }).select('_id').lean();
}

/** Tell every available driver an order is waiting (except the ones listed). */
export async function announceOpenOrder(order, { except = [] } = {}) {
  const skip = new Set(except.map(String));
  const drivers = await approvedDrivers({ driverAvailable: { $ne: false } });
  const text = `🚚 طلب توصيل جديد: ${order.itemName}، التسليم ${dayText(order.expectedDelivery)}. اللي يقبله الأول ياخده.`;
  await Promise.all(drivers.filter((d) => !skip.has(d._id.toString())).map((d) => notifyUser(d._id, text, `/driver/orders/${order._id}`)));
}

/** Called right after the supplier confirms: the order becomes open to all drivers. */
export async function openDispatch(orderId) {
  const order = await Order.findOneAndUpdate(
    { _id: orderId, status: 'confirmed', 'dispatch.state': { $exists: false } },
    { $set: { 'dispatch.state': 'open' } },
    { new: true }
  );
  if (order) await announceOpenOrder(order);
  return order;
}

/** Visible to this driver in "available": open (and not declined by them) or requested to them. */
export function availableFilter(driverId) {
  return {
    status: 'confirmed',
    $or: [
      { 'dispatch.state': 'open', 'dispatch.declinedBy': { $ne: driverId } },
      { 'dispatch.state': 'requested', 'dispatch.driver': driverId }
    ]
  };
}

export function driverCanSee(order, driverId) {
  const id = String(driverId);
  const d = order.dispatch || {};
  const mine = d.driver && String(d.driver._id || d.driver) === id;
  if (mine) return true;
  if (order.status !== 'confirmed') return false;
  return d.state === 'open' && !(d.declinedBy || []).some((x) => String(x) === id);
}

/** Recompute a driver's average rating and delivery count. */
export async function refreshDriverRating(driverId) {
  const [rated, deliveries] = await Promise.all([
    Order.aggregate([
      { $match: { 'driverRatings.driver': driverId } },
      { $unwind: '$driverRatings' },
      { $match: { 'driverRatings.driver': driverId } },
      { $group: { _id: null, avg: { $avg: '$driverRatings.score' }, count: { $sum: 1 } } }
    ]),
    Order.countDocuments({ 'dispatch.driver': driverId, status: 'completed' })
  ]);
  const r = rated[0];
  const set = { 'driverRating.count': r ? r.count : 0, 'driverRating.deliveries': deliveries };
  if (r) set['driverRating.score'] = Math.round(r.avg * 10) / 10;
  await User.updateOne({ _id: driverId, role: 'driver' }, r ? { $set: set } : { $set: set, $unset: { 'driverRating.score': 1 } });
}

export function publicDriver(driver, { withPhone = false } = {}) {
  if (!driver || !driver._id) return null;
  return {
    id: driver._id.toString(),
    name: driver.name,
    phone: withPhone ? driver.phone || '' : undefined,
    vehicleType: driver.vehicle?.type || '',
    plate: withPhone ? driver.vehicle?.plate || '' : undefined,
    capacityTons: driver.vehicle?.capacityTons ?? null,
    rating: driver.driverRating?.score ?? null,
    ratingCount: driver.driverRating?.count || 0,
    deliveries: driver.driverRating?.deliveries || 0,
    available: driver.driverAvailable !== false
  };
}

/** Dispatch block for contractor / supplier / admin views of an order. */
export function serializeDispatch(order, viewer) {
  const d = order.dispatch;
  if (!d || !d.state) return null;
  const driver = d.driver && d.driver._id ? d.driver : null;
  const taken = ['accepted', 'picked_up'].includes(d.state);
  const isAdmin = viewer.role === 'admin';
  const isSupplier = viewer.role === 'supplier';
  const mine = (order.driverRatings || []).find((r) => String(r.by) === String(viewer._id));
  return {
    state: d.state,
    // The contractor only learns who the driver is once one accepted.
    driver: driver && (taken || isAdmin || isSupplier) ? publicDriver(driver, { withPhone: taken || isAdmin }) : null,
    requestedByRole: d.requestedByRole || null,
    requestedAt: d.requestedAt || null,
    acceptedAt: d.acceptedAt || null,
    pickedUpAt: d.pickedUpAt || null,
    declinedCount: (d.declinedBy || []).length,
    myRating: mine ? { score: mine.score, comment: mine.comment || '' } : null
  };
}

const point = (p) => (p ? fromPoint(p) : null);

/** What a driver sees. Names and phones of the parties only once the job is theirs. */
export function serializeForDriver(order, driverId, here = null) {
  const d = order.dispatch || {};
  const mine = Boolean(d.driver && String(d.driver._id || d.driver) === String(driverId));
  const supplier = order.supplier && order.supplier._id ? order.supplier : {};
  const contractor = order.contractor && order.contractor._id ? order.contractor : {};
  const pickup = point(supplier.location);
  const dropoff = point(order.deliveryLocation);
  const km = (a, b) => (a && b ? roundKm(haversineKm(a, b)) : null);
  const active = order.status === 'confirmed';
  return {
    id: order._id.toString(),
    title: order.itemName,
    status: order.status,
    cancelled: order.status === 'rejected',
    state: d.state || null,
    mine,
    requestedToMe: d.state === 'requested' && mine,
    expectedDelivery: order.expectedDelivery || null,
    confirmedAt: order.confirmedAt || null,
    acceptedAt: d.acceptedAt || null,
    pickedUpAt: d.pickedUpAt || null,
    deliveredAt: order.deliveredAt || null,
    items: orderLines(order).map((l) => ({
      name: l.itemName,
      quantity: l.quantity,
      unit: l.unit,
      deliveredQuantity: l.deliveredQuantity ?? null
    })),
    note: mine ? order.note || '' : '',
    pickup: {
      name: supplier.company || supplier.name || '',
      address: supplier.address || '',
      location: pickup,
      phone: mine ? supplier.phone || '' : undefined
    },
    dropoff: {
      siteName: order.siteName || '',
      address: order.deliveryAddress || '',
      location: dropoff,
      contactName: mine ? contractor.company || contractor.name || '' : undefined,
      phone: mine ? contractor.phone || '' : undefined
    },
    tripKm: km(pickup, dropoff),
    // What the driver collects from the contractor on delivery (Wasla's price).
    fare:
      order.transport && typeof order.transport.amount === 'number'
        ? { amount: order.transport.amount, vehicle: order.transport.vehicle || '', trips: order.transport.trips || 1, weightTons: order.transport.weightTons ?? null }
        : null,
    fromMeKm: here ? km(here, pickup) : null,
    // The driver hands this to the contractor on site.
    deliveryPin: mine && active ? order.deliveryPin || null : null,
    myRating: mine ? (order.driverRatings || []).filter((r) => String(r.driver) === String(driverId)).map((r) => ({ role: r.role, score: r.score, comment: r.comment || '' })) : []
  };
}

export { orderLines };
