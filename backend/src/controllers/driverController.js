import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { BCRYPT_ROUNDS } from '../services/bootstrapService.js';
import { createResetLink, ADMIN_LINK_TTL_MS } from './passwordController.js';
import { Order, User, DriverDocument, licenseView } from '../models/index.js';
import { processCatalogImage } from '../services/imageService.js';
import { notifyAdmins } from '../services/notificationService.js';
import { notifyUser } from '../services/notificationService.js';
import {
  DRIVER_SELECT,
  announceOpenOrder,
  availableFilter,
  driverCanSee,
  driverLicensed,
  orderFitsVehicle,
  publicDriver,
  refreshDriverRating,
  serializeForDriver
} from '../services/dispatchService.js';
import { fromPoint, haversineKm, roundKm } from '../utils/geo.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/AppError.js';

const DRIVER_ORDER_POPULATE = [
  { path: 'supplier', select: 'name company phone address location' },
  { path: 'contractor', select: 'name company phone' }
];

const here = (q) => {
  const lat = Number(q.lat);
  const lng = Number(q.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
};

const ensureId = (id) => {
  if (!mongoose.isValidObjectId(id)) throw notFound('الطلب مش موجود.');
};

const partyLabel = (u) => (u ? u.company || u.name : '');

// ── Driver side ───────────────────────────────────────────────

/** ?view=available|mine|done, optional lat/lng to sort by distance to pickup. */
export async function listDriverOrders(req, res) {
  const me = req.user._id;
  const licensed = driverLicensed(req.user);
  const view = ['available', 'mine', 'done'].includes(req.query.view) ? req.query.view : 'available';
  const filter =
    view === 'available'
      ? licensed
        ? availableFilter(req.user)
        : { _id: null }
      : view === 'mine'
        ? { 'dispatch.driver': me, status: 'confirmed', 'dispatch.state': { $in: ['accepted', 'picked_up'] } }
        : { 'dispatch.driver': me, status: { $in: ['completed', 'rejected'] }, 'dispatch.state': { $in: ['accepted', 'picked_up'] } };
  const orders = await Order.find(filter)
    .populate(DRIVER_ORDER_POPULATE)
    .sort(view === 'done' ? { deliveredAt: -1, updatedAt: -1 } : { expectedDelivery: 1, confirmedAt: 1 })
    .limit(view === 'done' ? 200 : 300);
  const at = here(req.query);
  const counts = await Promise.all([
    licensed ? Order.countDocuments(availableFilter(req.user)) : 0,
    Order.countDocuments({ 'dispatch.driver': me, status: 'confirmed', 'dispatch.state': { $in: ['accepted', 'picked_up'] } })
  ]);
  res.json({
    orders: orders.map((o) => serializeForDriver(o, me, at)),
    counts: { available: counts[0], mine: counts[1] },
    rating: publicDriver(req.user),
    license: licenseView(req.user)
  });
}

async function loadForDriver(req) {
  ensureId(req.params.id);
  const order = await Order.findById(req.params.id).populate(DRIVER_ORDER_POPULATE);
  if (!order || !driverCanSee(order, req.user)) throw notFound('الطلب ده مش متاح ليك. ممكن سواق تاني أخده.');
  return order;
}

export async function getDriverOrder(req, res) {
  const order = await loadForDriver(req);
  res.json({ order: serializeForDriver(order, req.user._id, here(req.query)) });
}

export async function acceptOrder(req, res) {
  ensureId(req.params.id);
  const me = req.user._id;
  if (!driverLicensed(req.user)) throw forbidden('لازم ترفع رخصتك والإدارة توافق عليها قبل ما تقبل توصيلات.');
  if (req.user.driverAvailable === false) throw conflict('انت مقفل استقبال الطلبات. شغّله الأول من فوق.');
  const now = new Date();
  // Atomic: only one driver can take an open order (and it needs his kind of truck).
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, ...availableFilter(req.user) },
    { $set: { 'dispatch.state': 'accepted', 'dispatch.driver': me, 'dispatch.acceptedAt': now } },
    { new: true }
  ).populate(DRIVER_ORDER_POPULATE);
  if (!order) throw conflict('الطلب ده مبقاش متاح. غالبًا سواق تاني أخده أو اتلغى.');

  const msg = `🚚 السواق ${req.user.name} قبل توصيل طلب ${order.itemName}. رقمه: ${req.user.phone}.`;
  await Promise.all([
    notifyUser(order.supplier._id, msg, `/orders/${order._id}`),
    notifyUser(order.contractor._id, `🚚 السواق ${req.user.name} هيوصّلك طلب ${order.itemName}.`, `/orders/${order._id}`),
    order.dispatch.requestedByRole === 'admin' && order.dispatch.requestedBy
      ? notifyUser(order.dispatch.requestedBy, msg, `/orders/${order._id}`)
      : null
  ]);
  res.json({ order: serializeForDriver(order, me) });
}

/** Turn down a request sent to me, or hide an open order. It goes (back) to every driver. */
export async function declineOrder(req, res) {
  ensureId(req.params.id);
  const me = req.user._id;
  const reason = String(req.body?.reason || '').trim().slice(0, 200);
  const before = await Order.findOne({ _id: req.params.id, ...availableFilter(req.user) }).populate(DRIVER_ORDER_POPULATE);
  if (!before) throw conflict('الطلب ده مبقاش متاح.');
  const wasRequested = before.dispatch.state === 'requested';
  const order = await Order.findOneAndUpdate(
    { _id: before._id, ...availableFilter(req.user) },
    {
      $set: { 'dispatch.state': 'open' },
      $unset: { 'dispatch.driver': 1 },
      $addToSet: { 'dispatch.declinedBy': me }
    },
    { new: true }
  );
  if (!order) throw conflict('الطلب ده مبقاش متاح.');
  if (wasRequested) {
    const text = `السواق ${req.user.name} اعتذر عن توصيل طلب ${order.itemName}${reason ? `: ${reason}` : ''}. الطلب اتبعت لكل السواقين.`;
    const tell = [notifyUser(before.supplier._id, text, `/orders/${order._id}`)];
    if (before.dispatch.requestedByRole === 'admin' && before.dispatch.requestedBy) tell.push(notifyUser(before.dispatch.requestedBy, text, `/orders/${order._id}`));
    await Promise.all(tell);
    await announceOpenOrder(order, { except: order.dispatch.declinedBy || [] });
  }
  res.json({ ok: true });
}

export async function pickupOrder(req, res) {
  ensureId(req.params.id);
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, status: 'confirmed', 'dispatch.driver': req.user._id, 'dispatch.state': 'accepted' },
    { $set: { 'dispatch.state': 'picked_up', 'dispatch.pickedUpAt': new Date() } },
    { new: true }
  ).populate(DRIVER_ORDER_POPULATE);
  if (!order) throw conflict('مينفعش تعلّم الطلب ده إنه اتحمّل دلوقتي.');
  await Promise.all([
    notifyUser(order.contractor._id, `🚚 طلب ${order.itemName} اتحمّل وفي الطريق ليك مع السواق ${req.user.name} (${req.user.phone}).`, `/orders/${order._id}`),
    notifyUser(order.supplier._id, `📦 السواق ${req.user.name} حمّل طلب ${order.itemName} وخرج.`, `/orders/${order._id}`)
  ]);
  res.json({ order: serializeForDriver(order, req.user._id) });
}

/** Give back an accepted job before loading it. */
export async function withdrawOrder(req, res) {
  ensureId(req.params.id);
  const me = req.user._id;
  const reason = String(req.body?.reason || '').trim().slice(0, 200);
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, status: 'confirmed', 'dispatch.driver': me, 'dispatch.state': 'accepted' },
    {
      $set: { 'dispatch.state': 'open' },
      $unset: { 'dispatch.driver': 1, 'dispatch.acceptedAt': 1 },
      $addToSet: { 'dispatch.declinedBy': me }
    },
    { new: true }
  ).populate(DRIVER_ORDER_POPULATE);
  if (!order) throw conflict('مينفعش تعتذر عن الطلب ده دلوقتي. لو اتحمّل كلّم المورد.');
  const text = `⚠️ السواق ${req.user.name} اعتذر عن طلب ${order.itemName} بعد ما قبله${reason ? `: ${reason}` : ''}. الطلب رجع لكل السواقين.`;
  await Promise.all([
    notifyUser(order.supplier._id, text, `/orders/${order._id}`),
    notifyUser(order.contractor._id, `السواق اللي كان هيوصّل طلب ${order.itemName} اعتذر. بندوّر على سواق تاني.`, `/orders/${order._id}`)
  ]);
  await announceOpenOrder(order, { except: order.dispatch.declinedBy || [] });
  res.json({ ok: true });
}

export async function setAvailability(req, res) {
  const available = Boolean(req.body?.available);
  await User.updateOne({ _id: req.user._id, role: 'driver' }, { $set: { driverAvailable: available } });
  res.json({ available });
}

// ── Supplier / admin side ─────────────────────────────────────

async function loadForDispatcher(req) {
  ensureId(req.params.id);
  const order = await Order.findById(req.params.id).populate({ path: 'supplier', select: 'name company location' });
  if (!order) throw notFound('الطلب مش موجود.');
  const isAdmin = req.user.role === 'admin';
  if (!isAdmin && String(order.supplier._id) !== String(req.user._id)) throw forbidden('الطلب ده مش تبعك.');
  return order;
}

/** Drivers to choose from: best rated first, then nearest to the supplier. */
export async function listDriversForOrder(req, res) {
  const order = await loadForDispatcher(req);
  const from = fromPoint(order.pickup?.location) || fromPoint(order.supplier.location);
  const drivers = await User.find({ role: 'driver', status: 'approved' }).select(`${DRIVER_SELECT} location`).limit(500).lean();
  const list = drivers
    .map((d) => {
      const p = fromPoint(d.location);
      return { ...publicDriver(d, { withPhone: true }), fits: orderFitsVehicle(order, d.vehicle?.type), distanceKm: from && p ? roundKm(haversineKm(from, p)) : null };
    })
    .sort((a, b) => Number(b.fits && b.licensed) - Number(a.fits && a.licensed) || Number(b.available) - Number(a.available) || (b.rating ?? 0) - (a.rating ?? 0) || (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
  const declined = new Set((order.dispatch?.declinedBy || []).map(String));
  res.json({ drivers: list.map((d) => ({ ...d, declined: declined.has(d.id) })) });
}

/** body.driverId: send to that driver; null: back to every driver. */
export async function dispatchOrder(req, res) {
  const order = await loadForDispatcher(req);
  const isAdmin = req.user.role === 'admin';
  if (order.status !== 'confirmed') throw conflict('اختيار السواق بيبقى بعد تأكيد الطلب وقبل التسليم.');
  // Once a driver accepted, the job is his: only the admin can move it.
  if (['accepted', 'picked_up'].includes(order.dispatch?.state) && !isAdmin) {
    throw conflict(
      order.dispatch.state === 'picked_up'
        ? 'الطلب اتحمّل خلاص مع السواق. كلّم الإدارة لو محتاج تغيّره.'
        : 'السواق قبل التوصيلة خلاص، فمينفعش تغيّره. كلّم الإدارة لو فيه مشكلة.'
    );
  }

  const previous = order.dispatch?.driver ? String(order.dispatch.driver) : null;
  const driverId = req.body?.driverId || null;
  let driver = null;
  if (driverId) {
    if (!mongoose.isValidObjectId(driverId)) throw badRequest('السواق مش صحيح.');
    driver = await User.findOne({ _id: driverId, role: 'driver', status: 'approved' }).select(DRIVER_SELECT);
    if (!driver) throw notFound('السواق ده مش موجود أو حسابه مش مفعّل.');
    if (driver.driverAvailable === false) throw conflict(`${driver.name} قافل استقبال الطلبات دلوقتي. اختار سواق تاني.`);
    if (!driverLicensed(driver)) throw conflict(`رخصة ${driver.name} لسه ما اتراجعتش. اختار سواق تاني.`);
    if (!orderFitsVehicle(order, driver.vehicle?.type)) throw conflict(`الطلب ده محتاج ${order.transport.vehicle}، وعربية ${driver.name} ${driver.vehicle?.type || 'مش محددة'}.`);
  }

  const now = new Date();
  const update = driver
    ? {
        $set: {
          'dispatch.state': 'requested',
          'dispatch.driver': driver._id,
          'dispatch.requestedBy': req.user._id,
          'dispatch.requestedByRole': isAdmin ? 'admin' : 'supplier',
          'dispatch.requestedAt': now
        },
        $unset: { 'dispatch.acceptedAt': 1, 'dispatch.pickedUpAt': 1 },
        $pull: { 'dispatch.declinedBy': driver._id }
      }
    : {
        $set: { 'dispatch.state': 'open', 'dispatch.requestedBy': req.user._id, 'dispatch.requestedByRole': isAdmin ? 'admin' : 'supplier', 'dispatch.requestedAt': now },
        $unset: { 'dispatch.driver': 1, 'dispatch.acceptedAt': 1, 'dispatch.pickedUpAt': 1 }
      };
  const updated = await Order.findOneAndUpdate({ _id: order._id, status: 'confirmed' }, update, { new: true });
  if (!updated) throw conflict('الطلب اتغيّر. حدّث الصفحة.');

  const who = isAdmin ? 'إدارة وصلة' : partyLabel(order.supplier);
  if (previous && previous !== String(driver?._id || '')) {
    await notifyUser(previous, `${who} شال طلب ${updated.itemName} منك. متروحش تحمّله.`, '/driver');
  }
  if (driver) {
    await notifyUser(driver._id, `📩 ${who} بيطلب منك توصيل ${updated.itemName}. افتح الطلب واقبل أو اعتذر.`, `/driver/orders/${updated._id}`);
  } else {
    await announceOpenOrder(updated, { except: updated.dispatch.declinedBy || [] });
  }
  res.json({ ok: true, state: updated.dispatch.state });
}

/** Contractor or supplier rates the driver after delivery (once each). */
export async function rateDriver(req, res) {
  ensureId(req.params.id);
  const score = Number(req.body?.score);
  if (!Number.isInteger(score) || score < 1 || score > 5) throw badRequest('اختار من ١ لـ ٥ نجوم.');
  const comment = String(req.body?.comment || '').trim().slice(0, 300);
  const role = req.user.role;
  const party = role === 'contractor' || role === 'customer' ? 'contractor' : 'supplier';
  const order = await Order.findOne({ _id: req.params.id, [party]: req.user._id });
  if (!order) throw notFound('الطلب مش موجود.');
  if (order.status !== 'completed' || !order.dispatch?.driver) throw conflict('التقييم بيبقى بعد ما السواق يسلّم الطلب.');
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, 'driverRatings.by': { $ne: req.user._id } },
    { $push: { driverRatings: { by: req.user._id, role: party, driver: order.dispatch.driver, score, comment, at: new Date() } } },
    { new: true }
  );
  if (!updated) throw conflict('انت قيّمت السواق ده على الطلب ده قبل كده.');
  await refreshDriverRating(order.dispatch.driver);
  await notifyUser(order.dispatch.driver, `⭐ اتقيّمت ${score} من ٥ على توصيل ${order.itemName}.`, '/driver?view=done');
  res.json({ ok: true, rating: { score, comment } });
}

// ── Admin: add a driver ───────────────────────────────────────

/**
 * Creates an approved driver account. No password is typed here: the admin
 * gets a one-time link that the driver opens to choose their own password.
 */
export async function adminCreateDriver(req, res) {
  const { name, phone, email, vehicleType, plate, capacityTons, address } = req.body;
  if (await User.exists({ email })) throw conflict('الإيميل ده متسجل قبل كده.');
  const user = await User.create({
    role: 'driver',
    name,
    phone,
    email,
    address: address || '',
    status: 'approved',
    statusChangedAt: new Date(),
    passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString('base64url'), BCRYPT_ROUNDS),
    vehicle: { type: vehicleType, plate: plate || '', capacityTons: capacityTons ?? undefined }
  });
  const link = await createResetLink(user._id, 'admin', ADMIN_LINK_TTL_MS);
  res.status(201).json({ user: user.toPublicJSON(), setPasswordUrl: link.url, expiresAt: link.expiresAt });
}

/** Driver shares where he is while the job is his (every ~30 s from his phone). */
export async function shareLocation(req, res) {
  ensureId(req.params.id);
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw badRequest('المكان مش صحيح.');
  const now = new Date();
  const r = await Order.updateOne(
    {
      _id: req.params.id,
      status: 'confirmed',
      'dispatch.driver': req.user._id,
      'dispatch.state': { $in: ['accepted', 'picked_up'] },
      // At most every 10 s.
      $or: [{ 'dispatch.lastLocation.at': { $exists: false } }, { 'dispatch.lastLocation.at': { $lt: new Date(now.getTime() - 10000) } }]
    },
    { $set: { 'dispatch.lastLocation': { lat, lng, at: now } } }
  );
  res.json({ ok: true, saved: r.modifiedCount === 1 });
}

// ── Driver license ───────────────────────────────────────────

/**
 * Driver uploads his driving license (required) and vehicle license
 * (optional). Allowed while his account is still pending. Goes to admin review.
 */
export async function uploadLicense(req, res) {
  if (req.user.role !== 'driver') throw forbidden();
  const license = req.files?.license?.[0];
  const vehicle = req.files?.vehicle?.[0];
  if (!license && !req.user.driverLicense?.license) throw badRequest('ارفع صورة رخصة القيادة.');
  const save = async (file, kind) => {
    const img = await processCatalogImage(file);
    const doc = await DriverDocument.create({ owner: req.user._id, kind, data: img.data, contentType: img.contentType, size: img.size });
    return doc._id;
  };
  const old = { license: req.user.driverLicense?.license, vehicle: req.user.driverLicense?.vehicle };
  const set = { 'driverLicense.status': 'submitted', 'driverLicense.submittedAt': new Date(), 'driverLicense.note': '' };
  if (license) set['driverLicense.license'] = await save(license, 'license');
  if (vehicle) set['driverLicense.vehicle'] = await save(vehicle, 'vehicle');
  const user = await User.findByIdAndUpdate(req.user._id, { $set: set }, { new: true });
  const drop = [license && old.license, vehicle && old.vehicle].filter(Boolean);
  if (drop.length) await DriverDocument.deleteMany({ _id: { $in: drop }, owner: req.user._id });
  await notifyAdmins(`🪪 السواق ${user.name} رفع رخصته. راجعها.`, `/admin/accounts/${user._id}`).catch(() => null);
  res.json({ license: licenseView(user) });
}

/** A license photo: the driver himself or an admin. */
export async function getLicenseImage(req, res) {
  if (!mongoose.isValidObjectId(req.params.docId)) throw notFound('الصورة مش موجودة.');
  const doc = await DriverDocument.findById(req.params.docId).select('+data owner contentType').lean();
  if (!doc) throw notFound('الصورة مش موجودة.');
  if (req.user.role !== 'admin' && String(doc.owner) !== String(req.user._id)) throw forbidden();
  const buffer = Buffer.isBuffer(doc.data) ? doc.data : Buffer.from(doc.data.buffer || doc.data);
  res.set({ 'Content-Type': doc.contentType, 'Content-Length': String(buffer.length), 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(buffer);
}

/** Admin approves or rejects a driver's license. */
export async function reviewLicense(req, res) {
  ensureId(req.params.id);
  const { decision, note } = req.body;
  const driver = await User.findOne({ _id: req.params.id, role: 'driver' });
  if (!driver) throw notFound('السواق مش موجود.');
  if (!driver.driverLicense?.license) throw conflict('السواق لسه ما رفعش رخصته.');
  driver.driverLicense.status = decision === 'approve' ? 'approved' : 'rejected';
  driver.driverLicense.reviewedAt = new Date();
  driver.driverLicense.note = decision === 'approve' ? '' : note || '';
  await driver.save();
  await notifyUser(
    driver._id,
    decision === 'approve' ? '✅ رخصتك اتراجعت واتقبلت. تقدر تقبل توصيلات دلوقتي.' : `❌ رخصتك ما اتقبلتش${note ? `: ${note}` : ''}. ارفعها تاني من صفحة حسابك.`,
    '/driver'
  ).catch(() => null);
  res.json({ license: licenseView(driver) });
}
