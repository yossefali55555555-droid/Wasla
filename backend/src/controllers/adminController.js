import mongoose from 'mongoose';
import { User, Offer, Order, Category, MasterItem } from '../models/index.js';
import { notifyUser } from '../services/notificationService.js';
import { serializeOffer, serializeOrder } from '../utils/serialize.js';
import { badRequest, notFound, conflict } from '../utils/AppError.js';
import { formatEGP } from '../utils/money.js';

const ORDER_POPULATE = [
  { path: 'contractor', select: 'name company phone email address' },
  { path: 'supplier', select: 'name company phone email address paymentNumber accountNumber' }
];

const ensureId = (id, message) => {
  if (!mongoose.isValidObjectId(id)) throw notFound(message);
};

export async function stats(req, res) {
  const [contractors, suppliers, approvedOffers, totalOrders, completedAgg, shortageOrders, pendingAccounts, pendingOffers] =
    await Promise.all([
      User.countDocuments({ role: 'contractor' }),
      User.countDocuments({ role: 'supplier' }),
      Offer.countDocuments({ status: 'approved' }),
      Order.countDocuments({}),
      Order.aggregate([
        { $match: { status: 'completed' } },
        { $group: { _id: null, total: { $sum: '$finalInvoice' }, count: { $sum: 1 } } }
      ]),
      Order.countDocuments({ status: 'completed', hasShortage: true }),
      User.countDocuments({ status: 'pending', role: { $ne: 'admin' } }),
      Offer.countDocuments({ status: 'pending' })
    ]);

  res.json({
    stats: {
      contractors,
      suppliers,
      approvedOffers,
      totalOrders,
      // Total value of completed orders, based on DELIVERED quantity (final invoices).
      completedValue: completedAgg[0]?.total || 0,
      completedOrders: completedAgg[0]?.count || 0,
      shortageOrders,
      pendingAccounts,
      pendingOffers
    }
  });
}

export async function listUsers(req, res) {
  const q = req.validatedQuery || {};
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.role) filter.role = q.role;
  const users = await User.find(filter).sort({ createdAt: -1 }).limit(1000);
  res.json({ users: users.map((user) => user.toPublicJSON()) });
}

export async function setUserStatus(req, res) {
  ensureId(req.params.id, 'الحساب مش موجود.');
  const user = await User.findById(req.params.id);
  if (!user) throw notFound('الحساب مش موجود.');
  if (user.role === 'admin') throw conflict('مينفعش تغيّر حالة حساب أدمن.');

  user.status = req.body.status;
  user.statusChangedAt = new Date();
  await user.save();

  await notifyUser(
    user._id,
    user.status === 'approved'
      ? 'مبروك! حسابك اتفعّل وتقدر تستخدم وصلة دلوقتي. 🎉'
      : 'للأسف طلب تسجيلك اترفض. لو محتاج تستفسر كلّم إدارة وصلة.',
    user.role === 'supplier' ? '/supplier' : '/contractor'
  );

  res.json({ user: user.toPublicJSON() });
}

export async function listOffers(req, res) {
  const q = req.validatedQuery || {};
  const filter = {};
  if (q.status) filter.status = q.status;
  const offers = await Offer.find(filter)
    .populate('masterItem', 'name')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address phone status')
    .sort({ createdAt: -1 })
    .limit(1000)
    .lean();
  res.json({
    offers: offers.map((offer) => serializeOffer(offer, { includeSupplierPhone: true, includeSupplierStatus: true }))
  });
}

export async function setOfferStatus(req, res) {
  ensureId(req.params.id, 'العرض مش موجود.');
  const offer = await Offer.findById(req.params.id).populate('masterItem', 'name');
  if (!offer) throw notFound('العرض مش موجود.');

  offer.status = req.body.status;
  offer.reviewedAt = new Date();
  offer.reviewedBy = req.user._id;
  await offer.save();

  const itemName = offer.masterItem?.name || 'المنتج';
  await notifyUser(
    offer.supplier,
    offer.status === 'approved'
      ? `تمت الموافقة على عرضك: ${itemName} (فئة ${offer.classType}) بسعر ${formatEGP(offer.price)}. العرض ظاهر للمقاولين دلوقتي.`
      : `للأسف عرضك على ${itemName} (فئة ${offer.classType}) اترفض. راجع البيانات وضيف عرض جديد.`,
    '/supplier/offers'
  );

  const populated = await Offer.findById(offer._id)
    .populate('masterItem', 'name')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address phone status')
    .lean();
  res.json({ offer: serializeOffer(populated, { includeSupplierPhone: true, includeSupplierStatus: true }) });
}

export async function listOrders(req, res) {
  const q = req.validatedQuery || {};
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.shortage) {
    filter.status = 'completed';
    filter.hasShortage = true;
  }
  const orders = await Order.find(filter)
    .populate(ORDER_POPULATE)
    .sort(q.shortage ? { deliveredAt: -1 } : { createdAt: -1 })
    .limit(1000);
  res.json({ orders: orders.map((order) => serializeOrder(order, req.user)) });
}

// ── Categories ────────────────────────────────────────────────

export async function listCategories(req, res) {
  const [categories, counts] = await Promise.all([
    Category.find().sort({ name: 1 }).lean(),
    MasterItem.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }])
  ]);
  const countMap = new Map(counts.map((row) => [row._id.toString(), row.count]));
  res.json({
    categories: categories.map((category) => ({
      id: category._id.toString(),
      name: category.name,
      icon: category.icon,
      itemCount: countMap.get(category._id.toString()) || 0,
      canDelete: (countMap.get(category._id.toString()) || 0) === 0
    }))
  });
}

export async function createCategory(req, res) {
  const exists = await Category.exists({ name: req.body.name });
  if (exists) throw conflict('القسم ده موجود قبل كده.');
  const category = await Category.create({ name: req.body.name, icon: req.body.icon || '📦' });
  res.status(201).json({
    category: { id: category._id.toString(), name: category.name, icon: category.icon, itemCount: 0, canDelete: true }
  });
}

export async function deleteCategory(req, res) {
  ensureId(req.params.id, 'القسم مش موجود.');
  const category = await Category.findById(req.params.id);
  if (!category) throw notFound('القسم مش موجود.');
  // A category can only be removed when it no longer has catalog items.
  const itemCount = await MasterItem.countDocuments({ category: category._id });
  if (itemCount > 0) {
    throw conflict(`مينفعش تمسح القسم ده، فيه ${itemCount} منتج. امسح المنتجات الأول.`);
  }
  const offerCount = await Offer.countDocuments({ category: category._id });
  if (offerCount > 0) throw conflict('مينفعش تمسح القسم ده، لسه فيه عروض مرتبطة بيه.');
  await Category.deleteOne({ _id: category._id });
  res.json({ ok: true });
}

// ── Master catalog ────────────────────────────────────────────

export async function listMasterItems(req, res) {
  const filter = {};
  if (req.query.category) {
    if (!mongoose.isValidObjectId(req.query.category)) throw badRequest('القسم مش صحيح.');
    filter.category = req.query.category;
  }
  const [items, offerCounts] = await Promise.all([
    MasterItem.find(filter).populate('category', 'name icon').sort({ name: 1 }).lean(),
    Offer.aggregate([{ $group: { _id: '$masterItem', count: { $sum: 1 } } }])
  ]);
  const countMap = new Map(offerCounts.map((row) => [row._id.toString(), row.count]));
  res.json({
    items: items.map((item) => ({
      id: item._id.toString(),
      name: item.name,
      defaultUnit: item.defaultUnit,
      categoryId: item.category?._id?.toString() || '',
      categoryName: item.category?.name || '',
      categoryIcon: item.category?.icon || '',
      offerCount: countMap.get(item._id.toString()) || 0
    }))
  });
}

export async function createMasterItem(req, res) {
  const category = await Category.findById(req.body.categoryId);
  if (!category) throw badRequest('القسم مش موجود.', { fields: { categoryId: 'اختار قسم موجود.' } });
  const exists = await MasterItem.exists({ category: category._id, name: req.body.name });
  if (exists) throw conflict('المنتج ده موجود في القسم ده قبل كده.');
  const item = await MasterItem.create({ category: category._id, name: req.body.name, defaultUnit: req.body.defaultUnit });
  res.status(201).json({
    item: {
      id: item._id.toString(),
      name: item.name,
      defaultUnit: item.defaultUnit,
      categoryId: category._id.toString(),
      categoryName: category.name,
      categoryIcon: category.icon,
      offerCount: 0
    }
  });
}

/** What a delete would affect — shown in the confirmation warning before deleting. */
export async function masterItemImpact(req, res) {
  ensureId(req.params.id, 'المنتج مش موجود.');
  const item = await MasterItem.findById(req.params.id).lean();
  if (!item) throw notFound('المنتج مش موجود.');
  const offerIds = await Offer.find({ masterItem: item._id }).distinct('_id');
  const [pending, approved, rejected, openOrders] = await Promise.all([
    Offer.countDocuments({ masterItem: item._id, status: 'pending' }),
    Offer.countDocuments({ masterItem: item._id, status: 'approved' }),
    Offer.countDocuments({ masterItem: item._id, status: 'rejected' }),
    Order.countDocuments({ offer: { $in: offerIds }, status: { $in: ['pending', 'confirmed'] } })
  ]);
  res.json({
    impact: {
      itemName: item.name,
      offers: { total: offerIds.length, pending, approved, rejected },
      openOrders
    }
  });
}

/**
 * Deletes a master item and cascades to every supplier offer for it.
 * Orders are NOT deleted: they hold their own snapshot (item, unit, price,
 * supplier, contractor), so open orders can still be confirmed and delivered
 * and old invoices never change. Uses a transaction when the cluster supports it
 * (MongoDB Atlas always does); otherwise offers are removed first so no offer is
 * ever left pointing at a deleted item.
 */
export async function deleteMasterItem(req, res) {
  ensureId(req.params.id, 'المنتج مش موجود.');
  const item = await MasterItem.findById(req.params.id);
  if (!item) throw notFound('المنتج مش موجود.');

  let deletedOffers = 0;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const result = await Offer.deleteMany({ masterItem: item._id }, { session });
      deletedOffers = result.deletedCount;
      await MasterItem.deleteOne({ _id: item._id }, { session });
    });
  } catch (error) {
    const transactionsUnsupported =
      error &&
      (error.code === 20 ||
        error.codeName === 'IllegalOperation' ||
        /Transaction numbers are only allowed|replica set/i.test(error.message || ''));
    if (!transactionsUnsupported) throw error;
    const result = await Offer.deleteMany({ masterItem: item._id });
    deletedOffers = result.deletedCount;
    await MasterItem.deleteOne({ _id: item._id });
  } finally {
    await session.endSession();
  }

  res.json({ ok: true, deletedOffers });
}
