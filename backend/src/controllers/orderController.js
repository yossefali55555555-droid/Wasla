import mongoose from 'mongoose';
import { Offer, Order, Upload } from '../models/index.js';
import { notifyUser, notifyAdmins } from '../services/notificationService.js';
import { processDeliveryPhoto, processSignature } from '../services/imageService.js';
import { serializeOrder } from '../utils/serialize.js';
import { toPoint } from '../utils/geo.js';
import { lineTotal, roundMoney, roundQuantity, formatEGP, formatQuantity } from '../utils/money.js';
import { AppError, badRequest, notFound, forbidden, conflict } from '../utils/AppError.js';
import { deliveryFieldsSchema } from '../validators/schemas.js';

const ORDER_POPULATE = [
  { path: 'contractor', select: 'name company phone email address' },
  { path: 'supplier', select: 'name company phone email address paymentNumber accountNumber' }
];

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
  const allowed = req.user.role === 'admin' || contractorId === userId || supplierId === userId;
  if (!allowed) throw forbidden('الطلب ده مش تبعك.');
  return order;
}

export async function createOrder(req, res) {
  const { offerId, quantity, note, deliveryLocation, deliveryAddress } = req.body;

  const offer = await Offer.findById(offerId)
    .populate('masterItem', 'name')
    .populate('category', 'name')
    .populate('supplier', 'name company status');
  if (!offer || !offer.masterItem || !offer.supplier) throw notFound('العرض ده مش موجود.');
  if (offer.status !== 'approved' || !offer.active) throw conflict('العرض ده مش متاح للطلب دلوقتي.');
  if (offer.supplier.status !== 'approved') throw conflict('المورد ده مش متاح دلوقتي.');

  // Snapshot item, unit and price onto the order so later price changes never touch it.
  const unitPrice = roundMoney(offer.price);
  const order = await Order.create({
    offer: offer._id,
    itemName: offer.masterItem.name,
    unit: offer.unit,
    unitPrice,
    classType: offer.classType,
    material: offer.material,
    categoryName: offer.category?.name || '',
    masterItemId: offer.masterItem._id,
    contractor: req.user._id,
    supplier: offer.supplier._id,
    quantity,
    note,
    deliveryLocation: toPoint(deliveryLocation),
    deliveryAddress,
    originalTotal: lineTotal(unitPrice, quantity),
    status: 'pending'
  });

  await notifyUser(
    offer.supplier._id,
    `طلب جديد من ${req.user.company || req.user.name}: ${formatQuantity(quantity)} ${offer.unit} ${offer.masterItem.name} بإجمالي ${formatEGP(order.originalTotal)}. أكّد الطلب وحدد ميعاد التسليم.`,
    `/orders/${order._id}`
  );

  await order.populate(ORDER_POPULATE);
  res.status(201).json({ order: serializeOrder(order, req.user) });
}

export async function listOrders(req, res) {
  const q = req.validatedQuery || {};
  const filter = {};
  if (req.user.role === 'contractor') filter.contractor = req.user._id;
  else if (req.user.role === 'supplier') filter.supplier = req.user._id;
  else if (req.user.role !== 'admin') throw forbidden();
  if (q.status) filter.status = q.status;

  const orders = await Order.find(filter).populate(ORDER_POPULATE).sort({ createdAt: -1 }).limit(500);
  res.json({ orders: orders.map((order) => serializeOrder(order, req.user)) });
}

export async function getOrder(req, res) {
  const order = await loadAuthorizedOrder(req);
  res.json({ order: serializeOrder(order, req.user) });
}

export async function confirmOrder(req, res) {
  const order = await loadAuthorizedOrder(req, { populate: false });
  if (order.supplier.toString() !== req.user._id.toString()) throw forbidden('بس المورد صاحب الطلب يقدر يأكده.');
  if (order.status !== 'pending') throw conflict('الطلب ده اتأكد أو اترفض قبل كده.');

  const now = new Date();
  // Atomic transition guards against double submissions.
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, supplier: req.user._id, status: 'pending' },
    { $set: { status: 'confirmed', confirmedAt: now, expectedDelivery: req.body.expectedDelivery } },
    { new: true }
  ).populate(ORDER_POPULATE);
  if (!updated) throw conflict('الطلب ده اتأكد أو اترفض قبل كده.');

  await notifyUser(
    updated.contractor._id,
    `${req.user.company || req.user.name} أكّد طلبك (${updated.itemName}). التسليم المتوقع: ${formatCairoDateTime(updated.expectedDelivery)}. بيانات الدفع ورقم المورد ظاهرين في تفاصيل الطلب.`,
    `/orders/${updated._id}`
  );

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

  await notifyUser(
    updated.contractor._id,
    `للأسف ${req.user.company || req.user.name} رفض طلبك (${updated.itemName})${updated.rejectionReason ? `. السبب: ${updated.rejectionReason}` : ''}.`,
    `/orders/${updated._id}`
  );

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

  const parsed = deliveryFieldsSchema.safeParse(req.body || {});
  if (!parsed.success) {
    const fields = {};
    parsed.error.issues.forEach((issue) => {
      const key = issue.path.join('.') || '_';
      if (!fields[key]) fields[key] = issue.message;
    });
    throw badRequest(Object.values(fields)[0], { fields });
  }
  const { driverName, deliveryNote } = parsed.data;
  const deliveredQuantity = roundQuantity(parsed.data.deliveredQuantity);

  if (deliveredQuantity > order.quantity) {
    throw badRequest('الكمية المستلمة مينفعش تكون أكتر من الكمية المطلوبة.', {
      fields: { deliveredQuantity: `أقصى كمية ${formatQuantity(order.quantity)}.` }
    });
  }

  const signatureFile = req.files?.signature?.[0];
  const photoFile = req.files?.photo?.[0];
  if (!signatureFile) {
    throw badRequest('توقيع السواق مطلوب.', { fields: { signature: 'خلّي السواق يوقّع.' } });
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

  // Server-side invoice: finalInvoice = unitPrice × deliveredQuantity.
  const finalInvoice = lineTotal(order.unitPrice, deliveredQuantity);
  const hasShortage = deliveredQuantity < order.quantity;
  const shortageQuantity = hasShortage ? roundQuantity(order.quantity - deliveredQuantity) : 0;
  const shortageAmount = hasShortage ? roundMoney(order.originalTotal - finalInvoice) : 0;

  const completion = {
    status: 'completed',
    driverName,
    deliveredQuantity,
    deliveryNote,
    deliveredAt: new Date(),
    driverSignatureId: signatureDoc._id,
    finalInvoice,
    hasShortage,
    shortageQuantity,
    shortageAmount
  };
  if (photoDoc) completion.driverPhotoId = photoDoc._id;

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

  const contractorLabel = req.user.company || req.user.name;
  const supplierLabel = updated.supplier.company || updated.supplier.name;
  const link = `/orders/${updated._id}`;

  if (hasShortage) {
    await notifyUser(
      updated.supplier._id,
      `⚠️ تم استلام طلب ${updated.itemName} بعجز: المطلوب ${formatQuantity(updated.quantity)} ${updated.unit} والمستلم ${formatQuantity(deliveredQuantity)} ${updated.unit} (عجز ${formatQuantity(shortageQuantity)} ${updated.unit}). الفاتورة النهائية اتعدّلت من ${formatEGP(updated.originalTotal)} إلى ${formatEGP(finalInvoice)}. السواق: ${driverName}.`,
      link
    );
    await notifyAdmins(
      `⚠️ طلب اتسلم بعجز: ${updated.itemName} — المقاول ${contractorLabel} والمورد ${supplierLabel}. المطلوب ${formatQuantity(updated.quantity)} والمستلم ${formatQuantity(deliveredQuantity)} ${updated.unit}. الفاتورة الأصلية ${formatEGP(updated.originalTotal)} والنهائية ${formatEGP(finalInvoice)}.`,
      '/admin/shortages'
    );
  } else {
    await notifyUser(
      updated.supplier._id,
      `✅ تم استلام طلب ${updated.itemName} كامل (${formatQuantity(deliveredQuantity)} ${updated.unit}) وتوقيع السواق ${driverName}. الفاتورة النهائية: ${formatEGP(finalInvoice)}.`,
      link
    );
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
