import mongoose from 'mongoose';
import { Offer, Order, OrderMessage, Upload, User, publicDelivery } from '../models/index.js';
import { unreadCounts } from './messageController.js';
import { notifyUser, notifyAdmins } from '../services/notificationService.js';
import { processDeliveryPhoto, processSignature } from '../services/imageService.js';
import { serializeOrder, serializeOffer } from '../utils/serialize.js';
import { toPoint, fromPoint, haversineKm, roundKm } from '../utils/geo.js';
import { orderLines, orderTitle, linesText, shortageText } from '../services/orderItems.js';
import { openDispatch, refreshDriverRating } from '../services/dispatchService.js';
import { refreshSupplierRating } from '../services/supplierRating.js';
import { generateDeliveryPin, samePin, computeSeal, verifySeal, SEAL_VERSION, FAR_FROM_SITE_KM } from '../services/deliverySeal.js';
import { lineTotal, roundMoney, roundQuantity, formatEGP, formatQuantity } from '../utils/money.js';
import { getRates, quoteTransport } from '../services/transportService.js';
import { offerOrigin } from '../services/warehouseService.js';
import { reserveStock, releaseOrderStock, consumeOrderStock } from '../services/stockService.js';
import { AppError, badRequest, notFound, forbidden, conflict } from '../utils/AppError.js';
import { deliveryFieldsSchema } from '../validators/schemas.js';

const ORDER_POPULATE = [
  { path: 'contractor', select: 'name company phone email address' },
  { path: 'supplier', select: 'name company phone email address paymentNumber accountNumber' },
  { path: 'dispatch.driver', select: 'name phone vehicle driverRating driverAvailable' }
];

// Calendar day in Cairo (YYYY-MM-DD), to compare delivery day with today.
export function cairoDay(date) {
  return new Date(date).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
}

function formatCairoDateTime(date) {
  return new Date(date).toLocaleString('ar-EG', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

/** Loads an order and enforces ownership: contractor/supplier of the order, or an admin. */
async function loadAuthorizedOrder(req, { populate = true } = {}) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('الطلب مش موجود.');
  let query = Order.findById(req.params.id);
  if (populate) query = query.populate(ORDER_POPULATE);
  const order = await query;
  if (!order) throw notFound('الطلب مش موجود.');

  const userId = req.user._id.toString();
  const contractorId = (order.contractor._id || order.contractor).toString();
  const supplierId = (order.supplier._id || order.supplier).toString();
  // Staff follow up the WhatsApp orders they enter for contractors.
  const staffCase = req.user.role === 'staff' && order.createdVia === 'whatsapp';
  const allowed = req.user.role === 'admin' || staffCase || contractorId === userId || supplierId === userId;
  if (!allowed) throw forbidden('الطلب ده مش تبعك.');
  return order;
}

/**
 * Creates one order for `contractor` from offers of a single supplier.
 * body: { items?[{offerId, quantity}] | offerId+quantity, note, deliveryLocation, deliveryAddress, siteId? }
 * via/by: 'whatsapp' + the team member when the order is entered for the contractor.
 */
export async function placeOrder(contractor, body, { via = 'app', by = null } = {}) {
  const { note, deliveryLocation, deliveryAddress } = body;
  // Single-offer orders (offerId + quantity) and cart orders (items[]) share one path.
  const requested = body.items?.length ? body.items : [{ offerId: body.offerId, quantity: body.quantity }];

  const ids = requested.map((r) => r.offerId);
  const offers = await Offer.find({ _id: { $in: ids } })
    .populate('masterItem', 'name image imageUrl unitTons defaultUnit')
    .populate('category', 'name')
    .populate('supplier', 'name company status delivery location');
  const byId = new Map(offers.map((o) => [o._id.toString(), o]));

  const lines = [];
  let supplier = null;
  requested.forEach((r, index) => {
    const offer = byId.get(String(r.offerId));
    const field = body.items?.length ? `items.${index}.offerId` : 'offerId';
    if (!offer || !offer.masterItem || !offer.supplier) {
      throw notFound('منتج من اللي في الطلب مبقاش موجود. شيله من السلة وجرّب تاني.');
    }
    const name = offer.masterItem.name;
    if (offer.status !== 'approved' || !offer.active) {
      throw conflict(`عرض «${name}» مبقاش متاح للطلب. شيله من السلة وجرّب تاني.`);
    }
    if (offer.supplier.status !== 'approved') throw conflict('المورد ده مش متاح دلوقتي.');
    if (supplier && supplier._id.toString() !== offer.supplier._id.toString()) {
      throw badRequest('الطلب الواحد لازم يكون من مورد واحد.', { fields: { [field]: 'المنتج ده من مورد تاني.' } });
    }
    supplier = offer.supplier;

    // Snapshot item, unit and price so later price changes never touch the order.
    const unitPrice = roundMoney(offer.price);
    const quantity = roundQuantity(r.quantity);
    lines.push({
      offer: offer._id,
      masterItemId: offer.masterItem._id,
      itemName: name,
      unit: offer.unit,
      unitPrice,
      classType: offer.classType,
      material: offer.material,
      brand: offer.brand || '',
      categoryName: offer.category?.name || '',
      quantity,
      lineTotal: lineTotal(unitPrice, quantity)
    });
  });

  // Optional saved project site (must be one of the contractor's own).
  let siteRef = {};
  if (body.siteId) {
    const me = await User.findById(contractor._id).select('sites').lean();
    const site = (me?.sites || []).find((s) => s._id.toString() === body.siteId);
    if (site) siteRef = { site: site._id, siteName: site.name };
  }

  const originalTotal = roundMoney(lines.reduce((sum, l) => sum + l.lineTotal, 0));

  // Transport: Wasla's own price for this load and distance, fixed now. The
  // contractor pays it to whoever delivers, outside the goods invoice.
  const terms = publicDelivery(supplier.delivery);
  // One order leaves from one warehouse.
  const whKeys = new Set(offers.map((o) => String(o.warehouse || 'main')));
  if (whKeys.size > 1) {
    throw badRequest('البنود دي من أكتر من مخزن عند نفس المورد. اطلب كل مخزن في طلب لوحده.');
  }
  const first = offers[0];
  const from = offerOrigin(first, supplier);
  const pickup = first.warehouse
    ? { warehouse: first.warehouse, name: first.warehouseName || '', location: first.location }
    : supplier.location
      ? { name: '', location: supplier.location }
      : null;
  const quote = from
    ? quoteTransport(
        await getRates(),
        lines.map((l) => ({ unit: l.unit, itemName: l.itemName, quantity: l.quantity, unitTons: byId.get(String(l.offer))?.masterItem?.unitTons })),
        from,
        deliveryLocation
      )
    : null;
  const transport = quote
    ? {
        set: true,
        by: 'wasla',
        amount: quote.amount,
        vehicle: quote.vehicle,
        trips: quote.trips,
        perTrip: quote.perTrip,
        weightTons: quote.weightTons,
        weightKnown: quote.weightKnown,
        distanceKm: quote.distanceKm,
        ...(terms ? { days: terms.days } : {}),
        setAt: new Date()
      }
    : { set: false };
  const single = lines.length === 1 ? lines[0] : null;
  // Hold the quantities from the warehouse stock (all lines or none).
  await reserveStock(
    lines,
    new Map(lines.map((l) => [String(l.offer), { name: l.itemName, unit: l.unit }]))
  );
  let order;
  try {
  order = await Order.create({
    items: lines,
    offer: lines[0].offer,
    itemName: orderTitle(lines),
    // Summary fields mirror the line for one-item orders.
    unit: single?.unit,
    unitPrice: single?.unitPrice,
    classType: single?.classType,
    material: single ? single.material : '',
    categoryName: single ? single.categoryName : lines.length > 1 ? 'أكتر من منتج' : '',
    masterItemId: single?.masterItemId,
    quantity: single?.quantity,
    contractor: contractor._id,
    supplier: supplier._id,
    note,
    deliveryLocation: toPoint(deliveryLocation),
    deliveryAddress,
    transport,
    ...(pickup ? { pickup } : {}),
    ...siteRef,
    originalTotal,
    status: 'pending',
    stockReserved: true,
    createdVia: via,
    ...(by ? { createdBy: by } : {})
  });
  } catch (error) {
    await releaseOrderStock({ _id: null, stockReserved: true, items: lines }, { force: true });
    throw error;
  }

  const fromWhatsapp = via === 'whatsapp' ? ' (اتسجل من واتساب)' : '';
  await notifyUser(
    supplier._id,
    `طلب جديد من ${contractor.company || contractor.name}${fromWhatsapp}: ${linesText(lines)} بإجمالي ${formatEGP(originalTotal)}. أكّد الطلب وحدد ميعاد التسليم.`,
    `/orders/${order._id}`
  );
  if (via === 'whatsapp') {
    await notifyUser(
      contractor._id,
      `سجّلنالك طلب من واتساب: ${linesText(lines)} بإجمالي ${formatEGP(originalTotal)}. هنبلغك أول ما المورد يأكده.`,
      `/orders/${order._id}`
    );
  }

  await order.populate(ORDER_POPULATE);
  return order;
}

/**
 * Transport price before ordering: the same calculation placeOrder fixes on
 * the order. items from one or more suppliers; one quote per supplier.
 */
export async function quoteOrderTransport(req, res) {
  const { items, location } = req.body;
  const offers = await Offer.find({ _id: { $in: items.map((i) => i.offerId) } })
    .populate('masterItem', 'name unitTons')
    .populate('supplier', 'location delivery')
    .lean();
  const byId = new Map(offers.map((o) => [String(o._id), o]));
  const groups = new Map();
  items.forEach((i) => {
    const o = byId.get(String(i.offerId));
    if (!o || !o.supplier || !o.masterItem) return;
    const key = `${o.supplier._id}:${o.warehouse || 'main'}`;
    if (!groups.has(key)) groups.set(key, { supplier: o.supplier, from: offerOrigin(o), warehouseId: o.warehouse ? String(o.warehouse) : null, lines: [] });
    groups.get(key).lines.push({ unit: o.unit, itemName: o.masterItem.name, quantity: i.quantity, unitTons: o.masterItem.unitTons });
  });
  const rates = await getRates();
  const quotes = [...groups.values()].map((g) => {
    const q = quoteTransport(rates, g.lines, g.from, location);
    const terms = publicDelivery(g.supplier.delivery);
    return { supplierId: String(g.supplier._id), warehouseId: g.warehouseId, ...(q || { amount: null }), days: terms ? terms.days : null };
  });
  res.json({ quotes });
}

export async function createOrder(req, res) {
  const order = await placeOrder(req.user, req.body);
  res.status(201).json({ order: serializeOrder(order, req.user) });
}

export async function listOrders(req, res) {
  const q = req.validatedQuery || {};
  const filter = {};
  if (req.user.role === 'contractor' || req.user.role === 'customer') filter.contractor = req.user._id;
  else if (req.user.role === 'supplier') filter.supplier = req.user._id;
  else if (req.user.role === 'staff') filter.createdVia = 'whatsapp';
  else if (req.user.role !== 'admin') throw forbidden();
  if (q.status) filter.status = q.status;

  const orders = await Order.find(filter).populate(ORDER_POPULATE).sort({ createdAt: -1 }).limit(500);
  const unread = await unreadCounts(
    orders.map((o) => o._id),
    req.user._id
  );
  res.json({ orders: orders.map((order) => ({ ...serializeOrder(order, req.user), unreadMessages: unread.get(order._id.toString()) || 0 })) });
}

export const MAX_PIN_FAILURES = 5;

export async function getOrder(req, res) {
  const order = await loadAuthorizedOrder(req);
  const messageCount = await OrderMessage.countDocuments({ order: order._id });
  // Orders confirmed before delivery PINs existed get one the first time the supplier opens them.
  if (order.status === 'confirmed' && !order.deliveryPin && req.user.role === 'supplier') {
    const pin = generateDeliveryPin();
    await Order.updateOne({ _id: order._id, deliveryPin: { $exists: false } }, { $set: { deliveryPin: pin, deliveryPinFailures: 0 } });
    const fresh = await Order.findById(order._id).populate(ORDER_POPULATE);
    return res.json({ order: { ...serializeOrder(fresh, req.user), messageCount } });
  }
  res.json({ order: { ...serializeOrder(order, req.user), messageCount } });
}

/** Supplier issues a new delivery PIN (e.g. after it was locked by wrong attempts). */
export async function regenerateDeliveryPin(req, res) {
  const order = await loadAuthorizedOrder(req, { populate: false });
  if (order.supplier.toString() !== req.user._id.toString()) throw forbidden('بس المورد صاحب الطلب يقدر يغيّر الكود.');
  if (order.status !== 'confirmed') throw conflict('الكود بيتغيّر بس في الطلبات المؤكدة اللي لسه متسلمتش.');
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, supplier: req.user._id, status: 'confirmed' },
    { $set: { deliveryPin: generateDeliveryPin(), deliveryPinFailures: 0 } },
    { new: true }
  ).populate(ORDER_POPULATE);
  if (!updated) throw conflict('الطلب اتسلم خلاص.');
  res.json({ order: serializeOrder(updated, req.user) });
}

export async function confirmOrder(req, res) {
  const order = await loadAuthorizedOrder(req, { populate: false });
  if (order.supplier.toString() !== req.user._id.toString()) throw forbidden('بس المورد صاحب الطلب يقدر يأكده.');
  if (order.status !== 'pending') throw conflict('الطلب ده اتأكد أو اترفض قبل كده.');

  const now = new Date();
  // Atomic transition guards against double submissions.
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, supplier: req.user._id, status: 'pending' },
    {
      $set: {
        status: 'confirmed',
        confirmedAt: now,
        expectedDelivery: req.body.expectedDelivery,
        deliveryPin: generateDeliveryPin(),
        deliveryPinFailures: 0
      }
    },
    { new: true }
  ).populate(ORDER_POPULATE);
  if (!updated) throw conflict('الطلب ده اتأكد أو اترفض قبل كده.');

  await notifyUser(
    updated.contractor._id,
    `${req.user.company || req.user.name} أكّد طلبك (${updated.itemName}). التسليم المتوقع: ${formatCairoDateTime(updated.expectedDelivery)}. بيانات الدفع ورقم المورد ظاهرين في تفاصيل الطلب. وقت الاستلام هتحتاج كود التسليم اللي مع السواق.`,
    `/orders/${updated._id}`
  );

  await refreshSupplierRating(updated.supplier._id || updated.supplier);
  // Every driver sees the order now, unless the supplier picks one later.
  try {
    await openDispatch(updated._id);
  } catch (error) {
    console.error('[dispatch] could not open order to drivers:', error.message);
  }
  const fresh = await Order.findById(updated._id).populate(ORDER_POPULATE);
  res.json({ order: serializeOrder(fresh || updated, req.user) });
}

/**
 * "Order again": the old order's lines matched to offers that can still be
 * ordered today (current price). The client puts them in the cart.
 */
export async function reorderOptions(req, res) {
  const order = await loadAuthorizedOrder(req, { populate: false });
  if (order.contractor.toString() !== req.user._id.toString()) throw forbidden('الطلب ده مش بتاعك.');
  const lines = orderLines(order);
  const offers = await Offer.find({ _id: { $in: lines.map((l) => l.offer) } })
    .populate('masterItem', 'name image imageUrl')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address status rating founder delivery')
    .lean();
  const byId = new Map(offers.map((o) => [o._id.toString(), o]));
  const available = [];
  const unavailable = [];
  lines.forEach((line) => {
    const offer = byId.get(line.offer.toString());
    if (!offer || offer.status !== 'approved' || !offer.active || !offer.masterItem || offer.supplier?.status !== 'approved') {
      unavailable.push(line.itemName);
      return;
    }
    available.push({ offer: serializeOffer(offer), quantity: line.quantity, oldPrice: line.unitPrice });
  });
  res.json({ available, unavailable });
}

/**
 * Contractor cancels their own order while it is still waiting for the
 * supplier, or after confirmation when the supplier priced the transport above
 * what the contractor saw before ordering (until the goods are received).
 */
export async function cancelOrder(req, res) {
  const order = await loadAuthorizedOrder(req, { populate: false });
  if (order.contractor.toString() !== req.user._id.toString()) throw forbidden('بس المقاول صاحب الطلب يقدر يلغيه.');
  const transportCase = order.status === 'confirmed' && order.transport?.raised === true && !order.deliveredAt;
  if (order.status !== 'pending' && !transportCase) {
    throw conflict('الطلب اتأكد خلاص ومينفعش يتلغى. كلّم المورد من رقمه في تفاصيل الطلب.');
  }

  const filter = transportCase
    ? { _id: order._id, contractor: req.user._id, status: 'confirmed', 'transport.raised': true, deliveredAt: { $exists: false } }
    : { _id: order._id, contractor: req.user._id, status: 'pending' };
  const reason = req.body.reason || (transportCase ? 'سعر النقل أعلى من المتوقع.' : '');
  const updated = await Order.findOneAndUpdate(
    filter,
    { $set: { status: 'rejected', rejectedAt: new Date(), cancelledBy: 'contractor', rejectionReason: reason } },
    { new: true }
  ).populate(ORDER_POPULATE);
  if (!updated) throw conflict('الطلب اتغيّرت حالته ومينفعش يتلغى دلوقتي.');
  await releaseOrderStock(updated);

  await notifyUser(
    updated.supplier._id,
    transportCase
      ? `${req.user.company || req.user.name} لغى طلب ${updated.itemName} بعد ما شاف سعر النقل${updated.rejectionReason ? `. السبب: ${updated.rejectionReason}` : ''}. ما تبعتش البضاعة.`
      : `${req.user.company || req.user.name} لغى طلب ${updated.itemName} قبل ما تأكده${updated.rejectionReason ? `. السبب: ${updated.rejectionReason}` : ''}. مش محتاج تعمل حاجة.`,
    `/orders/${updated._id}`
  );
  const driverId = updated.dispatch?.driver?._id || updated.dispatch?.driver;
  if (transportCase && driverId) {
    await notifyUser(driverId, `🚫 طلب ${updated.itemName} اتلغى من المقاول. ما تحمّلش البضاعة.`, `/driver/orders/${updated._id}`).catch(() => null);
  }
  res.json({ order: serializeOrder(updated, req.user) });
}

export async function rejectOrder(req, res) {
  const order = await loadAuthorizedOrder(req, { populate: false });
  if (order.supplier.toString() !== req.user._id.toString()) throw forbidden('بس المورد صاحب الطلب يقدر يرفضه.');
  if (order.status !== 'pending') throw conflict('مينفعش ترفض طلب اتأكد أو اتقفل.');

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, supplier: req.user._id, status: 'pending' },
    { $set: { status: 'rejected', rejectedAt: new Date(), rejectionReason: req.body.reason || '' } },
    { new: true }
  ).populate(ORDER_POPULATE);
  if (!updated) throw conflict('مينفعش ترفض طلب اتأكد أو اتقفل.');
  await releaseOrderStock(updated);

  await notifyUser(
    updated.contractor._id,
    `للأسف ${req.user.company || req.user.name} رفض طلبك (${updated.itemName})${updated.rejectionReason ? `. السبب: ${updated.rejectionReason}` : ''}.`,
    `/orders/${updated._id}`
  );

  await refreshSupplierRating(updated.supplier._id || updated.supplier);
  res.json({ order: serializeOrder(updated, req.user) });
}

/**
 * One-step on-site delivery confirmation, submitted from the contractor's device
 * while the driver is present. Accepts multipart FormData with driverName,
 * deliveredQuantity, optional deliveryNote, a required signature PNG and an
 * optional photo. The final invoice is computed here — never on the client.
 */
export async function confirmDelivery(req, res) {
  const order = await loadAuthorizedOrder(req, { populate: false });
  if (order.contractor.toString() !== req.user._id.toString()) {
    throw forbidden('بس المقاول صاحب الطلب يقدر يأكد الاستلام.');
  }
  if (order.status !== 'confirmed') {
    throw conflict(order.status === 'completed' ? 'الطلب ده اتسلم قبل كده.' : 'لازم المورد يأكد الطلب الأول قبل الاستلام.');
  }
  // When the order went to a Wasla driver, it's received only after the driver
  // loaded it at the warehouse and set off. (The supplier's own truck has no
  // driver in Wasla, so this doesn't apply.)
  const dispatchState = order.dispatch?.state;
  if (dispatchState && dispatchState !== 'picked_up') {
    throw new AppError(
      409,
      dispatchState === 'accepted'
        ? 'السواق لسه ما حمّلش البضاعة من المخزن. الاستلام بيتأكد بعد ما يحمّل ويتحرك.'
        : 'لسه مفيش سواق قبل التوصيلة. الاستلام بيتأكد بعد ما السواق يحمّل البضاعة ويتحرك.',
      'NOT_PICKED_UP'
    );
  }
  // Delivery only on the agreed day. Earlier or later, the supplier moves the date first.
  if (order.expectedDelivery && cairoDay(order.expectedDelivery) !== cairoDay(Date.now())) {
    throw new AppError(
      409,
      `ميعاد التسليم ${formatCairoDateTime(order.expectedDelivery)}، مش النهارده. لو البضاعة وصلت، اطلب من المورد يعدّل الميعاد للنهارده وبعدين أكّد الاستلام.`,
      'WRONG_DAY'
    );
  }

  const parsed = deliveryFieldsSchema.safeParse(req.body || {});
  if (!parsed.success) {
    const fields = {};
    parsed.error.issues.forEach((issue) => {
      const key = issue.path.join('.') || '_';
      if (!fields[key]) fields[key] = issue.message;
    });
    throw badRequest(Object.values(fields)[0], { fields });
  }
  const { deliveryNote, deliveryPin, lat, lng, accuracy } = parsed.data;
  // A Wasla driver who took the order: their name comes from their account.
  // Otherwise (the supplier's own truck) the contractor types it.
  let driverName = parsed.data.driverName;
  if (order.dispatch?.driver && ['accepted', 'picked_up'].includes(order.dispatch.state)) {
    const driver = await User.findById(order.dispatch.driver).select('name').lean();
    if (driver?.name) driverName = driver.name;
  }
  if (!driverName || driverName.length < 2) throw badRequest('اكتب اسم السواق.', { fields: { driverName: 'اكتب اسم السواق.' } });

  // Delivered quantity per line; single-line orders may send one deliveredQuantity.
  const lines = orderLines(order).map((l) => (l.toObject ? l.toObject() : { ...l }));
  const sent = new Map((parsed.data.items || []).map((i) => [i.id, i.deliveredQuantity]));
  if (lines.length === 1 && !sent.size && parsed.data.deliveredQuantity !== undefined) {
    sent.set(lines[0]._id.toString(), parsed.data.deliveredQuantity);
  }
  const unknown = [...sent.keys()].find((id) => !lines.some((l) => l._id.toString() === id));
  if (unknown) throw badRequest('منتج من الكميات المستلمة مش في الطلب ده.');
  lines.forEach((line, index) => {
    const id = line._id.toString();
    const field = lines.length === 1 ? 'deliveredQuantity' : `items.${index}`;
    if (!sent.has(id)) {
      throw badRequest(`اكتب الكمية المستلمة من ${line.itemName}.`, { fields: { [field]: 'الكمية المستلمة مطلوبة.' } });
    }
    const delivered = roundQuantity(sent.get(id));
    if (delivered > line.quantity) {
      throw badRequest('الكمية المستلمة مينفعش تكون أكتر من الكمية المطلوبة.', {
        fields: { [field]: `أقصى كمية من ${line.itemName} ${formatQuantity(line.quantity)}.` }
      });
    }
    // Server-side line invoice: unitPrice × deliveredQuantity.
    line.deliveredQuantity = delivered;
    line.finalLine = lineTotal(line.unitPrice, delivered);
    line.shortageQuantity = delivered < line.quantity ? roundQuantity(line.quantity - delivered) : 0;
    line.shortageAmount = delivered < line.quantity ? roundMoney(line.lineTotal - line.finalLine) : 0;
  });

  const signatureFile = req.files?.signature?.[0];
  const photoFile = req.files?.photo?.[0];
  if (!signatureFile) {
    throw badRequest('توقيع السواق مطلوب.', { fields: { signature: 'خلّي السواق يوقّع.' } });
  }

  // A shortage changes the invoice, so it needs photo evidence.
  const hasShortage = lines.some((l) => l.shortageQuantity > 0);
  if (hasShortage && !photoFile) {
    throw badRequest('في حالة العجز لازم تصوّر البون أو الحمولة.', {
      fields: { photo: 'صوّر البون أو الحمولة عشان العجز يتثبت.' }
    });
  }

  // Delivery PIN: proves the driver came from this supplier.
  if (!order.deliveryPin) {
    throw conflict('كود التسليم لسه مطلعش. اطلب من المورد يفتح الطلب من حسابه عشان الكود يظهرله.');
  }
  if (order.deliveryPinFailures >= MAX_PIN_FAILURES) {
    throw new AppError(423, 'الكود اتقفل بعد محاولات غلط كتير. اطلب من المورد يطلّع كود جديد من صفحة الطلب.', 'PIN_LOCKED', {
      fields: { deliveryPin: 'الكود اتقفل. المورد لازم يطلّع كود جديد.' }
    });
  }
  if (!samePin(deliveryPin, order.deliveryPin)) {
    const bumped = await Order.findOneAndUpdate(
      { _id: order._id, status: 'confirmed' },
      { $inc: { deliveryPinFailures: 1 } },
      { new: true }
    );
    const failures = bumped?.deliveryPinFailures ?? MAX_PIN_FAILURES;
    if (failures >= MAX_PIN_FAILURES) {
      const contractorName = req.user.company || req.user.name;
      await notifyUser(
        order.supplier,
        `🔒 كود التسليم لطلب ${order.itemName} اتقفل بعد ${MAX_PIN_FAILURES} محاولات غلط من ${contractorName}. افتح الطلب وطلّع كود جديد وابعته للسواق.`,
        `/orders/${order._id}`
      );
      await notifyAdmins(
        `🔒 كود التسليم لطلب ${order.itemName} (المقاول ${contractorName}) اتقفل بعد ${MAX_PIN_FAILURES} محاولات غلط.`,
        `/orders/${order._id}`
      );
    }
    const left = Math.max(0, MAX_PIN_FAILURES - failures);
    const message = left > 0 ? `كود التسليم غلط. فاضلك ${left} محاولات.` : 'كود التسليم غلط والكود اتقفل. اطلب من المورد كود جديد.';
    throw badRequest(message, { fields: { deliveryPin: message } });
  }

  const signature = await processSignature(signatureFile);
  const photo = photoFile ? await processDeliveryPhoto(photoFile) : null;

  const signatureDoc = await Upload.create({
    data: signature.data,
    contentType: signature.contentType,
    size: signature.size,
    width: signature.width,
    height: signature.height,
    kind: 'signature',
    order: order._id,
    uploadedBy: req.user._id
  });
  let photoDoc = null;
  try {
    if (photo) {
      photoDoc = await Upload.create({
        data: photo.data,
        contentType: photo.contentType,
        size: photo.size,
        width: photo.width,
        height: photo.height,
        kind: 'photo',
        order: order._id,
        uploadedBy: req.user._id
      });
    }
  } catch (error) {
    await Upload.deleteOne({ _id: signatureDoc._id });
    throw error;
  }

  // Server-side invoice: finalInvoice = Σ unitPrice × deliveredQuantity.
  const finalInvoice = roundMoney(lines.reduce((sum, l) => sum + l.finalLine, 0));
  const shortageAmount = hasShortage ? roundMoney(order.originalTotal - finalInvoice) : 0;
  const single = lines.length === 1 ? lines[0] : null;

  const completion = {
    status: 'completed',
    items: lines,
    driverName,
    // Summary quantities are only meaningful for one-line orders.
    deliveredQuantity: single ? single.deliveredQuantity : undefined,
    shortageQuantity: single ? single.shortageQuantity : 0,
    deliveryNote,
    deliveredAt: new Date(),
    driverSignatureId: signatureDoc._id,
    finalInvoice,
    hasShortage,
    shortageAmount
  };
  if (completion.deliveredQuantity === undefined) delete completion.deliveredQuantity;
  if (photoDoc) completion.driverPhotoId = photoDoc._id;

  // Where the device was at confirmation, compared with the order's delivery point.
  const check = {
    pinVerified: true,
    locationMissing: true,
    farFromSite: false,
    ip: String(req.ip || '').slice(0, 64),
    userAgent: String(req.get('user-agent') || '').slice(0, 300)
  };
  const site = fromPoint(order.deliveryLocation);
  if (lat !== undefined && lng !== undefined) {
    check.location = toPoint({ lat, lng });
    check.locationMissing = false;
    if (accuracy !== undefined) check.accuracyM = Math.round(accuracy);
    if (site) {
      const km = haversineKm(site, { lat, lng });
      check.distanceKm = roundKm(km);
      check.farFromSite = km - (accuracy || 0) / 1000 > FAR_FROM_SITE_KM;
    }
  }
  completion.deliveryCheck = check;

  // Tamper seal over the final record and the exact image bytes.
  completion.deliverySealVersion = SEAL_VERSION;
  completion.deliverySeal = computeSeal(
    { ...order.toObject(), ...completion },
    { signature: signature.data, photo: photo ? photo.data : null }
  );

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, contractor: req.user._id, status: 'confirmed' },
    { $set: completion },
    { new: true }
  ).populate(ORDER_POPULATE);

  if (!updated) {
    // Another request completed it first: discard the images we just stored.
    await Upload.deleteMany({ _id: { $in: [signatureDoc._id, photoDoc?._id].filter(Boolean) } });
    throw new AppError(409, 'الطلب ده اتسلم قبل كده.', 'ALREADY_COMPLETED');
  }
  await consumeOrderStock(updated).catch((error) => console.error('[stock] consume failed', error?.message));

  const contractorLabel = req.user.company || req.user.name;
  const supplierLabel = updated.supplier.company || updated.supplier.name;
  const link = `/orders/${updated._id}`;

  if (hasShortage) {
    await notifyUser(
      updated.supplier._id,
      `⚠️ تم استلام طلب ${updated.itemName} بعجز: ${shortageText(lines)}. الفاتورة النهائية اتعدّلت من ${formatEGP(updated.originalTotal)} إلى ${formatEGP(finalInvoice)}. السواق: ${driverName}.`,
      link
    );
    await notifyAdmins(
      `⚠️ طلب اتسلم بعجز: ${updated.itemName} — المقاول ${contractorLabel} والمورد ${supplierLabel}. ${shortageText(lines)}. الفاتورة الأصلية ${formatEGP(updated.originalTotal)} والنهائية ${formatEGP(finalInvoice)}.`,
      '/admin/shortages'
    );
  }
  if (check.farFromSite) {
    await notifyAdmins(
      `📍 تأكيد استلام بعيد عن موقع المشروع: طلب ${updated.itemName} (المقاول ${contractorLabel} والمورد ${supplierLabel}) اتأكد على بعد ${formatQuantity(check.distanceKm)} كم من عنوان التسليم.`,
      link
    );
  }
  if (!hasShortage) {
    await notifyUser(
      updated.supplier._id,
      `✅ تم استلام طلب ${updated.itemName} كامل (${linesText(lines, { field: 'deliveredQuantity' })}) وتوقيع السواق ${driverName}. الفاتورة النهائية: ${formatEGP(finalInvoice)}.`,
      link
    );
  }

  await refreshSupplierRating(updated.supplier._id || updated.supplier);
  const assignedDriver = updated.dispatch?.driver?._id || updated.dispatch?.driver;
  if (assignedDriver && ['accepted', 'picked_up'].includes(updated.dispatch.state)) {
    await notifyUser(assignedDriver, `✅ طلب ${updated.itemName} اتسلّم للمقاول. شكرًا!`, `/driver/orders/${updated._id}`);
    await refreshDriverRating(assignedDriver);
  }
  res.json({ order: serializeOrder(updated, req.user) });
}

/** Contractor dashboard numbers. */
export async function contractorSummary(req, res) {
  const rows = await Order.aggregate([
    { $match: { contractor: req.user._id } },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
        value: { $sum: { $ifNull: ['$finalInvoice', 0] } }
      }
    }
  ]);
  const orders = { pending: 0, confirmed: 0, completed: 0, rejected: 0 };
  let completedValue = 0;
  rows.forEach((row) => {
    orders[row._id] = row.count;
    if (row._id === 'completed') completedValue = row.value;
  });
  res.json({ orders, completedValue });
}

/** Admin: recompute the tamper seal of a delivered order. */
export async function verifyDeliverySeal(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('الطلب مش موجود.');
  const order = await Order.findById(req.params.id);
  if (!order) throw notFound('الطلب مش موجود.');
  if (order.status !== 'completed') throw conflict('الطلب لسه متسلمش.');
  if (!order.deliverySeal) {
    return res.json({ sealed: false, valid: null, checkedAt: new Date() });
  }
  const ids = [order.driverSignatureId, order.driverPhotoId].filter(Boolean);
  const uploads = await Upload.find({ _id: { $in: ids } }).select('+data');
  const byId = new Map(uploads.map((u) => [u._id.toString(), u.data]));
  const signature = order.driverSignatureId ? byId.get(order.driverSignatureId.toString()) : null;
  const photo = order.driverPhotoId ? byId.get(order.driverPhotoId.toString()) : null;
  const missingImage = (order.driverSignatureId && !signature) || (order.driverPhotoId && !photo);
  const valid = !missingImage && verifySeal(order, { signature, photo });
  res.json({ sealed: true, valid, checkedAt: new Date() });
}


/** Supplier (or admin) moves the delivery date of a confirmed order. */
export async function rescheduleOrder(req, res) {
  const order = await loadAuthorizedOrder(req, { populate: false });
  const isAdmin = req.user.role === 'admin';
  if (!isAdmin && order.supplier.toString() !== req.user._id.toString()) throw forbidden('بس المورد صاحب الطلب يقدر يعدّل الميعاد.');
  if (order.status !== 'confirmed') throw conflict('الميعاد بيتعدّل بس للطلبات المؤكدة اللي لسه متسلمتش.');
  const { expectedDelivery, reason } = req.body;
  const before = order.expectedDelivery;
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: 'confirmed' },
    { $set: { expectedDelivery } },
    { new: true }
  ).populate(ORDER_POPULATE);
  if (!updated) throw conflict('الطلب اتغيّر. حدّث الصفحة.');
  const who = isAdmin ? 'إدارة وصلة' : req.user.company || req.user.name;
  const text = `📅 ${who} غيّر ميعاد تسليم ${updated.itemName}${before ? ` من ${formatCairoDateTime(before)}` : ''} إلى ${formatCairoDateTime(expectedDelivery)}${reason ? ` (${reason})` : ''}.`;
  const tell = [notifyUser(updated.contractor._id, text, `/orders/${updated._id}`)];
  const driver = updated.dispatch?.driver?._id;
  if (driver) tell.push(notifyUser(driver, text, `/driver/orders/${updated._id}`));
  if (isAdmin) tell.push(notifyUser(updated.supplier._id, text, `/orders/${updated._id}`));
  await Promise.all(tell);
  res.json({ order: serializeOrder(updated, req.user) });
}

/** Contractor: the goods came on another day — ask the supplier to fix the date. */
export async function requestReschedule(req, res) {
  const order = await loadAuthorizedOrder(req, { populate: false });
  if (order.contractor.toString() !== req.user._id.toString()) throw forbidden('الطلب ده مش بتاعك.');
  if (order.status !== 'confirmed') throw conflict('الطلب ده مش مستني استلام.');
  await notifyUser(
    order.supplier,
    `📅 ${req.user.company || req.user.name} بيقول إن طلب ${order.itemName} وصل النهارده، والميعاد المسجل ${formatCairoDateTime(order.expectedDelivery)}. عدّل الميعاد للنهارده عشان يقدر يأكد الاستلام.`,
    `/orders/${order._id}`
  );
  res.json({ ok: true });
}
