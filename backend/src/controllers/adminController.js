import mongoose from 'mongoose';
import { User, Offer, Order, Category, MasterItem, CatalogImage, imageRef, OrderMessage, Upload, Notification, PasswordReset, PushSubscription, DriverDocument, WaDraft, StockMove } from '../models/index.js';
import { pickWarehouse, warehouseFields } from '../services/warehouseService.js';
import { logMove } from '../services/stockService.js';
import { processCatalogImage } from '../services/imageService.js';
import { defaultUnitTons, getRates, saveRates, DEFAULT_RATES } from '../services/transportService.js';

/** Transport rate table (admin). */
export async function getTransportRates(req, res) {
  res.json({ rates: await getRates(), defaults: DEFAULT_RATES });
}

export async function setTransportRates(req, res) {
  res.json({ rates: await saveRates(req.body) });
}
import { notifyUser } from '../services/notificationService.js';
import { serializeOffer, serializeOrder } from '../utils/serialize.js';
import { badRequest, notFound, conflict } from '../utils/AppError.js';
import { formatEGP } from '../utils/money.js';

const ORDER_POPULATE = [
  { path: 'contractor', select: 'name company phone email address' },
  { path: 'supplier', select: 'name company phone email address paymentNumber accountNumber' },
  { path: 'dispatch.driver', select: 'name phone vehicle driverRating driverAvailable' }
];

const ensureId = (id, message) => {
  if (!mongoose.isValidObjectId(id)) throw notFound(message);
};

export async function stats(req, res) {
  const [contractors, suppliers, drivers, customers, approvedOffers, totalOrders, completedAgg, shortageOrders, pendingAccounts, pendingOffers, pendingPriceChanges] =
    await Promise.all([
      User.countDocuments({ role: 'contractor' }),
      User.countDocuments({ role: 'supplier' }),
      User.countDocuments({ role: 'driver' }),
      User.countDocuments({ role: 'customer' }),
      Offer.countDocuments({ status: 'approved' }),
      Order.countDocuments({}),
      Order.aggregate([
        { $match: { status: 'completed' } },
        { $group: { _id: null, total: { $sum: '$finalInvoice' }, count: { $sum: 1 } } }
      ]),
      Order.countDocuments({ status: 'completed', hasShortage: true }),
      User.countDocuments({ status: 'pending', role: { $ne: 'admin' } }),
      Offer.countDocuments({ status: 'pending' }),
      Offer.countDocuments({ 'pendingPrice.price': { $exists: true } })
    ]);

  res.json({
    stats: {
      contractors,
      suppliers,
      drivers,
      customers,
      approvedOffers,
      totalOrders,
      // Total value of completed orders, based on DELIVERED quantity (final invoices).
      completedValue: completedAgg[0]?.total || 0,
      completedOrders: completedAgg[0]?.count || 0,
      shortageOrders,
      pendingAccounts,
      pendingOffers,
      pendingPriceChanges
    }
  });
}

// ── Accounts by department ───────────────────────────────────
// Nobody picks a "department" when registering. A supplier belongs to a
// department when it has offers there (not rejected); a contractor when it
// ordered products from it. So the lists always reflect real activity.

async function supplierIdsIn(categoryId) {
  return Offer.distinct('supplier', { category: categoryId, status: { $ne: 'rejected' } });
}

async function contractorIdsIn(categoryName) {
  return Order.distinct('contractor', { $or: [{ 'items.categoryName': categoryName }, { categoryName }] });
}

export async function listUsers(req, res) {
  const q = req.validatedQuery || {};
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.role) filter.role = q.role;
  if (q.category) {
    const category = await Category.findById(q.category).lean();
    if (!category) throw notFound('القسم مش موجود.');
    const [suppliers, contractors] = await Promise.all([
      q.role === 'contractor' ? [] : supplierIdsIn(category._id),
      q.role === 'supplier' ? [] : contractorIdsIn(category.name)
    ]);
    filter._id = { $in: [...suppliers, ...contractors] };
  }
  const users = await User.find(filter).sort({ createdAt: -1 }).limit(1000);
  res.json({ users: users.map((user) => user.toPublicJSON()) });
}

/** Departments with how many suppliers / contractors work in each. */
export async function userCategories(req, res) {
  const [categories, supplierRows, contractorRows] = await Promise.all([
    Category.find().sort({ name: 1 }).lean(),
    Offer.aggregate([
      { $match: { status: { $ne: 'rejected' } } },
      { $group: { _id: { c: '$category', s: '$supplier' } } },
      { $group: { _id: '$_id.c', count: { $sum: 1 } } }
    ]),
    Order.aggregate([
      { $unwind: '$items' },
      { $group: { _id: { c: '$items.categoryName', u: '$contractor' } } },
      { $group: { _id: '$_id.c', count: { $sum: 1 } } }
    ])
  ]);
  const suppliers = new Map(supplierRows.map((r) => [String(r._id), r.count]));
  const contractors = new Map(contractorRows.map((r) => [r._id, r.count]));
  res.json({
    categories: categories.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      icon: c.icon,
      suppliers: suppliers.get(c._id.toString()) || 0,
      contractors: contractors.get(c.name) || 0
    }))
  });
}

/** One account with everything it did: departments, offers, orders. */
export async function userOverview(req, res) {
  ensureId(req.params.id, 'الحساب مش موجود.');
  const user = await User.findById(req.params.id);
  if (!user) throw notFound('الحساب مش موجود.');
  const side = user.role === 'supplier' ? 'supplier' : 'contractor';
  const [offers, orders, categories] = await Promise.all([
    user.role === 'supplier'
      ? Offer.find({ supplier: user._id })
          .populate('masterItem', 'name image imageUrl')
          .populate('category', 'name icon')
          .sort({ createdAt: -1 })
          .limit(1000)
          .lean()
      : [],
    user.role === 'admin'
      ? []
      : Order.find(
          user.role === 'driver'
            ? { 'dispatch.driver': user._id }
            : user.role === 'staff'
              ? { createdVia: 'whatsapp', createdBy: user._id }
              : { [side]: user._id }
        )
          .populate(ORDER_POPULATE)
          .sort({ createdAt: -1 })
          .limit(1000),
    Category.find().select('name icon').lean()
  ]);
  const iconOf = new Map(categories.map((c) => [c.name, c.icon]));

  const serializedOrders = orders.map((o) => serializeOrder(o, req.user));
  const departments = new Map();
  const bump = (name, icon, key) => {
    if (!name) return;
    const d = departments.get(name) || { name, icon: icon || iconOf.get(name) || '', offers: 0, orders: 0 };
    d[key] += 1;
    if (icon && !d.icon) d.icon = icon;
    departments.set(name, d);
  };
  offers.forEach((o) => {
    if (o.status !== 'rejected') bump(o.category?.name, o.category?.icon, 'offers');
  });
  serializedOrders.forEach((o) => {
    new Set((o.items || []).map((l) => l.categoryName).filter(Boolean)).forEach((name) => bump(name, '', 'orders'));
  });

  const sumBy = (list, key) => list.reduce((acc, x) => ((acc[x[key]] = (acc[x[key]] || 0) + 1), acc), {});
  const delivered = serializedOrders.filter((o) => o.status === 'completed').reduce((sum, o) => sum + (o.finalInvoice || 0), 0);
  const [invitedBy, invited] = await Promise.all([
    user.invitedBy ? User.findById(user.invitedBy).select('name company role').lean() : null,
    User.find({ invitedBy: user._id }).select('name company role status createdAt').sort({ createdAt: -1 }).limit(200).lean()
  ]);
  res.json({
    user: user.toPublicJSON(),
    invitedBy: invitedBy ? { id: invitedBy._id.toString(), name: invitedBy.company || invitedBy.name, role: invitedBy.role } : null,
    invited: invited.map((u) => ({ id: u._id.toString(), name: u.company || u.name, role: u.role, status: u.status, createdAt: u.createdAt })),
    departments: [...departments.values()].sort((a, b) => b.offers + b.orders - (a.offers + a.orders)),
    stats: {
      offers: offers.length,
      offersByStatus: sumBy(offers, 'status'),
      orders: serializedOrders.length,
      ordersByStatus: sumBy(serializedOrders, 'status'),
      delivered: Math.round(delivered * 100) / 100
    },
    offers: offers.map((offer) => serializeOffer(offer, { includeSupplierPhone: true, includeSupplierStatus: true })),
    orders: serializedOrders
  });
}

/** One offer: details, full price history and the orders placed on it. */
export async function offerDetails(req, res) {
  ensureId(req.params.id, 'العرض مش موجود.');
  const offer = await Offer.findById(req.params.id)
    .populate('masterItem', 'name defaultUnit')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address phone status rating founder')
    .lean();
  if (!offer) throw notFound('العرض مش موجود.');
  const orders = await Order.find({ $or: [{ 'items.offer': offer._id }, { offer: offer._id }] })
    .populate(ORDER_POPULATE)
    .sort({ createdAt: -1 })
    .limit(300);
  res.json({
    offer: {
      ...serializeOffer(offer, { includeSupplierPhone: true, includeSupplierStatus: true }),
      createdAt: offer.createdAt,
      updatedAt: offer.updatedAt,
      reviewedAt: offer.reviewedAt || null,
      priceHistory: (offer.priceHistory || []).map(({ from, to, requestedAt, approvedAt, note }) => ({ from, to, requestedAt: requestedAt || null, approvedAt: approvedAt || null, note: note || '' }))
    },
    orders: orders.map((o) => serializeOrder(o, req.user))
  });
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
    .populate('masterItem', 'name image imageUrl')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address phone status founder')
    .sort({ createdAt: -1 })
    .limit(1000)
    .lean();
  res.json({
    offers: offers.map((offer) => serializeOffer(offer, { includeSupplierPhone: true, includeSupplierStatus: true }))
  });
}

export async function setOfferStatus(req, res) {
  ensureId(req.params.id, 'العرض مش موجود.');
  const offer = await Offer.findById(req.params.id).populate('masterItem', 'name image imageUrl');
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
    .populate('masterItem', 'name image imageUrl')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address phone status founder')
    .lean();
  res.json({ offer: serializeOffer(populated, { includeSupplierPhone: true, includeSupplierStatus: true }) });
}

/** Price changes waiting for approval, with the current market for the same item. */
export async function listPriceChanges(req, res) {
  const offers = await Offer.find({ 'pendingPrice.price': { $exists: true } })
    .populate('masterItem', 'name image imageUrl')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address phone status founder')
    .sort({ 'pendingPrice.requestedAt': 1 })
    .limit(500)
    .lean();

  // Market for each item: other approved, active offers (current prices).
  const itemIds = [...new Set(offers.map((o) => o.masterItem?._id?.toString()).filter(Boolean))];
  const market = await Offer.aggregate([
    { $match: { status: 'approved', active: true, masterItem: { $in: itemIds.map((id) => new mongoose.Types.ObjectId(id)) } } },
    { $group: { _id: { item: '$masterItem', classType: '$classType' }, min: { $min: '$price' }, max: { $max: '$price' }, avg: { $avg: '$price' }, count: { $sum: 1 } } }
  ]);
  const marketKey = (item, cls) => `${item}:${cls}`;
  const marketMap = new Map(market.map((m) => [marketKey(m._id.item.toString(), m._id.classType), m]));

  res.json({
    offers: offers.map((offer) => {
      const m = offer.masterItem ? marketMap.get(marketKey(offer.masterItem._id.toString(), offer.classType)) : null;
      return {
        ...serializeOffer(offer, { includeSupplierPhone: true, includeSupplierStatus: true }),
        market: m ? { min: m.min, max: m.max, avg: Math.round(m.avg * 100) / 100, count: m.count } : null
      };
    })
  });
}

/** Admin approves or rejects a pending price change. */
export async function decidePriceChange(req, res) {
  ensureId(req.params.id, 'العرض مش موجود.');
  const offer = await Offer.findById(req.params.id).populate('masterItem', 'name image imageUrl');
  if (!offer) throw notFound('العرض مش موجود.');
  if (!offer.pendingPrice || !offer.pendingPrice.price) throw conflict('مفيش تعديل سعر مستني على العرض ده.');

  const itemName = offer.masterItem?.name || 'المنتج';
  const from = offer.price;
  const to = offer.pendingPrice.price;
  const now = new Date();

  if (req.body.decision === 'approve') {
    // Apply only if the request is still the same one (no race with a newer request).
    const updated = await Offer.findOneAndUpdate(
      { _id: offer._id, 'pendingPrice.price': to, 'pendingPrice.requestedAt': offer.pendingPrice.requestedAt },
      {
        $set: { price: to, reviewedAt: now, reviewedBy: req.user._id },
        $unset: { pendingPrice: 1 },
        $push: { priceHistory: { $each: [{ from, to, approvedAt: now, approvedBy: req.user._id }], $slice: -20 } }
      },
      { new: true }
    );
    if (!updated) throw conflict('المورد غيّر الطلب. حدّث الصفحة وراجعه تاني.');
    await notifyUser(
      offer.supplier,
      `✅ الإدارة وافقت على السعر الجديد لـ ${itemName} (فئة ${offer.classType}): ${formatEGP(to)} بدل ${formatEGP(from)}. الطلبات الجديدة بالسعر ده، والطلبات القديمة بسعرها.`,
      '/supplier/offers'
    );
  } else {
    await Offer.updateOne({ _id: offer._id }, { $unset: { pendingPrice: 1 } });
    await notifyUser(
      offer.supplier,
      `السعر الجديد لـ ${itemName} (${formatEGP(to)}) اترفض${req.body.reason ? `: ${req.body.reason}` : '.'} العرض لسه شغال بسعره القديم ${formatEGP(from)}.`,
      '/supplier/offers'
    );
  }
  res.json({ ok: true });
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
      imageId: imageRef(item),
      imageUrl: item.imageUrl || '',
      unitTons: item.unitTons ?? null,
      guessTons: defaultUnitTons(item.defaultUnit, item.name),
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

/**
 * Rename a catalog item or fix its unit. Offers carry their own copy of the
 * unit, so they follow the new unit; their prices are left as they are.
 * Orders keep their snapshot and never change.
 */
export async function updateMasterItem(req, res) {
  ensureId(req.params.id, 'المنتج مش موجود.');
  const item = await MasterItem.findById(req.params.id);
  if (!item) throw notFound('المنتج مش موجود.');
  const name = req.body.name ?? item.name;
  const defaultUnit = req.body.defaultUnit ?? item.defaultUnit;
  if (name !== item.name && (await MasterItem.exists({ _id: { $ne: item._id }, category: item.category, name }))) {
    throw conflict('فيه منتج بنفس الاسم في القسم ده.');
  }
  const unitChanged = defaultUnit !== item.defaultUnit;
  item.name = name;
  item.defaultUnit = defaultUnit;
  if (req.body.unitTons !== undefined) item.unitTons = req.body.unitTons === null ? undefined : req.body.unitTons;
  await item.save();
  let updatedOffers = 0;
  if (unitChanged) {
    const result = await Offer.updateMany({ masterItem: item._id }, { $set: { unit: defaultUnit } });
    updatedOffers = result.modifiedCount || 0;
  }
  const category = await Category.findById(item.category).lean();
  const offerCount = await Offer.countDocuments({ masterItem: item._id });
  res.json({
    item: {
      id: item._id.toString(),
      name: item.name,
      defaultUnit: item.defaultUnit,
      categoryId: item.category.toString(),
      categoryName: category?.name || '',
      categoryIcon: category?.icon || '',
      imageId: imageRef(item),
      imageUrl: item.imageUrl || '',
      unitTons: item.unitTons ?? null,
      guessTons: defaultUnitTons(item.defaultUnit, item.name),
      offerCount
    },
    updatedOffers
  });
}

/** Admin points a product's photo at an https link (replaces an uploaded one). */
export async function setMasterItemImageUrl(req, res) {
  ensureId(req.params.id, 'المنتج مش موجود.');
  const item = await MasterItem.findById(req.params.id);
  if (!item) throw notFound('المنتج مش موجود.');
  const old = item.image;
  item.image = null;
  item.imageUrl = req.body.url;
  item.imageCredit = req.body.credit && (req.body.credit.author || req.body.credit.license) ? req.body.credit : undefined;
  await item.save();
  if (old) await CatalogImage.deleteOne({ _id: old });
  res.json({ imageId: item.imageUrl });
}

/** Admin sets (or replaces) a product's photo. The old one is removed. */
export async function setMasterItemImage(req, res) {
  ensureId(req.params.id, 'المنتج مش موجود.');
  const item = await MasterItem.findById(req.params.id);
  if (!item) throw notFound('المنتج مش موجود.');
  const file = req.files?.image?.[0];
  if (!file) throw badRequest('اختار صورة للمنتج.');
  const processed = await processCatalogImage(file);
  const image = await CatalogImage.create({ ...processed, masterItem: item._id, uploadedBy: req.user._id });
  const old = item.image;
  item.image = image._id;
  item.imageUrl = '';
  item.imageCredit = undefined;
  await item.save();
  if (old) await CatalogImage.deleteOne({ _id: old });
  res.json({ imageId: image._id.toString() });
}

export async function removeMasterItemImage(req, res) {
  ensureId(req.params.id, 'المنتج مش موجود.');
  const item = await MasterItem.findById(req.params.id);
  if (!item) throw notFound('المنتج مش موجود.');
  if (item.image) await CatalogImage.deleteOne({ _id: item.image });
  item.image = null;
  item.imageUrl = '';
  item.imageCredit = undefined;
  await item.save();
  res.json({ imageId: null });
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
      if (item.image) await CatalogImage.deleteOne({ _id: item.image }, { session });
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
    if (item.image) await CatalogImage.deleteOne({ _id: item.image });
  } finally {
    await session.endSession();
  }

  res.json({ ok: true, deletedOffers });
}


/** Mark or unmark a supplier as a founding supplier (badge on their offers). */
export async function setFounder(req, res) {
  ensureId(req.params.id, 'الحساب مش موجود.');
  const founder = Boolean(req.body?.founder);
  const user = await User.findOneAndUpdate({ _id: req.params.id, role: 'supplier' }, { $set: { founder } }, { new: true });
  if (!user) throw notFound('العلامة دي للموردين بس.');
  if (founder) await notifyUser(user._id, '🏅 بقيت «مورد مؤسس» في وصلة. العلامة دي هتظهر جنب عروضك للمقاولين. شكرًا إنك معانا من الأول!', '/supplier/offers');
  res.json({ user: user.toPublicJSON() });
}

// ── Admin clean-up (owner's request, Dec 2026) ───────────────

/** Admin deletes an offer. Orders keep their own snapshot, so they don't change. */
export async function adminDeleteOffer(req, res) {
  ensureId(req.params.id, 'العرض مش موجود.');
  const r = await Offer.deleteOne({ _id: req.params.id });
  if (!r.deletedCount) throw notFound('العرض مش موجود.');
  res.json({ ok: true });
}

/**
 * Admin permanently deletes a supplier, contractor or driver account with
 * everything tied to it: offers, orders it's part of (and their messages and
 * photos), notifications. Admin accounts can't be deleted here.
 */
export async function adminDeleteUser(req, res) {
  ensureId(req.params.id, 'الحساب مش موجود.');
  const user = await User.findById(req.params.id);
  if (!user) throw notFound('الحساب مش موجود.');
  if (user.role === 'admin') throw badRequest('مينفعش تمسح حساب أدمن من هنا.');
  if (String(user._id) === String(req.user._id)) throw badRequest('مينفعش تمسح حسابك.');
  const orders = await Order.find({ $or: [{ supplier: user._id }, { contractor: user._id }] }).select('_id').lean();
  const orderIds = orders.map((o) => o._id);
  const [offers, msgs, ups] = await Promise.all([
    Offer.deleteMany({ supplier: user._id }),
    OrderMessage.collection.deleteMany({ order: { $in: orderIds } }),
    Upload.deleteMany({ order: { $in: orderIds } })
  ]);
  await Order.deleteMany({ _id: { $in: orderIds } });
  // A driver on someone else's order: free the job.
  await Order.updateMany({ 'dispatch.driver': user._id }, { $set: { 'dispatch.state': 'open' }, $unset: { 'dispatch.driver': 1, 'dispatch.acceptedAt': 1, 'dispatch.pickedUpAt': 1, 'dispatch.lastLocation': 1 } });
  await Promise.all([
    Notification.deleteMany({ user: user._id }),
    PasswordReset.deleteMany({ user: user._id }),
    PushSubscription.deleteMany({ user: user._id }),
    DriverDocument.deleteMany({ owner: user._id }),
    StockMove.deleteMany({ supplier: user._id }),
    WaDraft.updateMany({ contractor: user._id }, { $unset: { contractor: 1 } })
  ]);
  await User.deleteOne({ _id: user._id });
  res.json({ ok: true, deleted: { offers: offers.deletedCount, orders: orderIds.length, messages: msgs.deletedCount, uploads: ups.deletedCount } });
}

/**
 * Admin adds offers to a supplier on one of his warehouses, already approved
 * (the admin is the reviewer). Skips a product+class the supplier already has there.
 */
export async function adminAddSupplierOffers(req, res) {
  ensureId(req.params.id, 'المورد مش موجود.');
  const supplier = await User.findOne({ _id: req.params.id, role: 'supplier' });
  if (!supplier) throw notFound('المورد مش موجود.');
  const w = pickWarehouse(supplier, req.body.warehouseId);
  if (!w) throw badRequest('المورد ده مالوش مخزن. ضيف مخزن الأول.');
  const items = await MasterItem.find({ _id: { $in: req.body.offers.map((o) => o.masterItemId) } }).select('name category defaultUnit').lean();
  const itemById = new Map(items.map((i) => [String(i._id), i]));
  const existing = await Offer.find({ supplier: supplier._id, warehouse: w._id }).select('masterItem classType').lean();
  const have = new Set(existing.map((o) => `${o.masterItem}:${o.classType}`));
  let created = 0;
  let skipped = 0;
  for (const o of req.body.offers) {
    const item = itemById.get(String(o.masterItemId));
    const key = `${o.masterItemId}:${o.classType}`;
    if (!item || have.has(key)) {
      skipped += 1;
      continue;
    }
    const made = await Offer.create({
      ...warehouseFields(w),
      supplier: supplier._id,
      category: item.category,
      masterItem: item._id,
      classType: o.classType,
      material: o.material || '',
      price: o.price,
      unit: item.defaultUnit,
      description: o.description || '',
      brand: o.brand || '',
      stock: o.stock,
      stockIn: o.stock,
      status: 'approved',
      active: true
    });
    await logMove({ ...made.toObject(), masterItem: { name: item.name } }, 'opening', o.stock).catch(() => null);
    have.add(key);
    created += 1;
  }
  res.json({ created, skipped });
}
