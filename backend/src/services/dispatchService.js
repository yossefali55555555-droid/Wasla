import { Order, User } from '../models/index.js';
import { notifyUser } from './notificationService.js';
import { fromPoint, haversineKm, roundKm } from '../utils/geo.js';
import { orderLines } from './orderItems.js';

/**
 * Drivers. A confirmed order goes to every driver by default ("open"); the
 * supplier or an admin can instead send it to one driver ("requested"). The
 * first driver to accept takes it. The order's four statuses never change here.
 */

export const DRIVER_SELECT = 'name phone vehicle driverRating driverAvailable status driverLicense.status';

const dayText = (date) =>
  date ? new Date(date).toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' }) : 'مفيش ميعاد';

async function approvedDrivers(extra = {}) {
  return User.find({ role: 'driver', status: 'approved', ...extra }).select('_id').lean();
}

/** Tell every available driver an order is waiting (except the ones listed). */
export async function announceOpenOrder(order, { except = [] } = {}) {
  const skip = new Set(except.map(String));
  const need = order.transport?.vehicle;
  const drivers = await approvedDrivers({ driverAvailable: { $ne: false }, 'driverLicense.status': 'approved', ...(need ? { 'vehicle.type': need } : {}) });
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

/** Orders without a priced truck (older ones) fit any vehicle. */
function vehicleFits(vehicleType) {
  return { $or: [{ 'transport.vehicle': { $exists: false } }, { 'transport.vehicle': { $in: [null, ''] } }, { 'transport.vehicle': vehicleType || '__none__' }] };
}

/** A driver takes jobs once an admin approved his license. */
export function driverLicensed(driver) {
  return driver?.driverLicense?.status === 'approved';
}

/**
 * Visible to this driver in "available": open (not declined by them) and
 * needing his kind of truck, or requested to them. driver: the user doc.
 */
export function availableFilter(driver) {
  const id = driver._id || driver;
  return {
    status: 'confirmed',
    $and: [
      {
        $or: [
          { 'dispatch.state': 'open', 'dispatch.declinedBy': { $ne: id } },
          { 'dispatch.state': 'requested', 'dispatch.driver': id }
        ]
      },
      vehicleFits(driver.vehicle?.type)
    ]
  };
}

export function orderFitsVehicle(order, vehicleType) {
  const need = order.transport?.vehicle;
  return !need || need === vehicleType;
}

export function driverCanSee(order, driver) {
  const driverId = driver._id || driver;
  const id = String(driverId);
  const d = order.dispatch || {};
  const mine = d.driver && String(d.driver._id || d.driver) === id;
  if (mine) return true;
  if (order.status !== 'confirmed') return false;
  return d.state === 'open' && !(d.declinedBy || []).some((x) => String(x) === id) && orderFitsVehicle(order, driver.vehicle?.type);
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
    licensed: driverLicensed(driver),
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
    // Live position while the driver has the job (contractor, supplier, admin).
    tracking:
      taken && order.status === 'confirmed' && d.lastLocation?.at
        ? { lat: d.lastLocation.lat, lng: d.lastLocation.lng, at: d.lastLocation.at }
        : null,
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
  // Load at the order's warehouse (older orders: the supplier's place).
  const pickup = point(order.pickup?.location) || point(supplier.location);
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
      name: `${supplier.company || supplier.name || ''}${order.pickup?.name ? ` (${order.pickup.name})` : ''}`,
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
