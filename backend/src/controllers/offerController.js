import { analyzeWarehouses } from '../services/warehouseAnalysis.js';
import mongoose from 'mongoose';
import { Offer, MasterItem, User, Order, StockMove } from '../models/index.js';
import { notifyAdmins } from '../services/notificationService.js';
import { publicRating, MIN_COMPLETED } from '../services/supplierRating.js';
import { buildPriceAnalysis } from '../services/priceAnalysis.js';
import { pickWarehouse, warehouseFields, offerOrigin } from '../services/warehouseService.js';
import { serializeOffer } from '../utils/serialize.js';
import { roundKm, haversineKm } from '../utils/geo.js';
import { badRequest, notFound, forbidden, conflict } from '../utils/AppError.js';
import { formatEGP, roundQuantity } from '../utils/money.js';
import { changeStock, logMove } from '../services/stockService.js';

/**
 * Supplier creates an offer. The item name, category and unit always come from
 * the admin-maintained master catalog — a supplier can never type a product name.
 */
export async function createOffer(req, res) {
  const { categoryId, masterItemId, classType, material, price, description, brand, warehouseId, stock } = req.body;

  const masterItem = await MasterItem.findById(masterItemId).populate('category', 'name');
  if (!masterItem) {
    throw badRequest('المنتج ده مش موجود في الكتالوج.', { fields: { masterItemId: 'اختار منتج من القائمة.' } });
  }
  if (masterItem.category._id.toString() !== categoryId) {
    throw badRequest('المنتج ده مش تابع للقسم اللي اخترته.', { fields: { masterItemId: 'المنتج مش في القسم ده.' } });
  }
  const warehouse = pickWarehouse(req.user, warehouseId);
  if (!warehouse) {
    throw badRequest(
      warehouseId ? 'المخزن ده مش موجود.' : 'لازم تضيف مخزن واحد على الأقل من صفحة البروفايل قبل ما تضيف عروض.',
      { fields: { warehouseId: 'اختار المخزن اللي البضاعة هتطلع منه.' } }
    );
  }

  const offer = await Offer.create({
    ...warehouseFields(warehouse),
    supplier: req.user._id,
    masterItem: masterItem._id,
    category: masterItem.category._id,
    classType,
    material,
    price,
    unit: masterItem.defaultUnit,
    description,
    brand: brand || '',
    stock: roundQuantity(stock),
    stockIn: roundQuantity(stock),
    status: 'pending',
    active: true
  });
  await logMove({ ...offer.toObject(), masterItem: masterItem }, 'opening', offer.stock).catch(() => null);

  await notifyAdmins(
    `عرض جديد مستني المراجعة: ${masterItem.name} (فئة ${classType}) بسعر ${formatEGP(price)} / ${masterItem.defaultUnit} من ${req.user.company || req.user.name}`,
    '/admin/offers'
  );

  const populated = await Offer.findById(offer._id).populate('masterItem', 'name image imageUrl').populate('category', 'name icon').populate('supplier', 'name company address founder delivery').lean();
  res.status(201).json({ offer: serializeOffer(populated) });
}

export async function listMyOffers(req, res) {
  const offers = await Offer.find({ supplier: req.user._id })
    .populate('masterItem', 'name image imageUrl')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address rating founder delivery')
    .sort({ createdAt: -1 })
    .lean();
  res.json({ offers: offers.map((offer) => serializeOffer(offer)) });
}

async function findOwnOffer(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('العرض مش موجود.');
  const offer = await Offer.findById(req.params.id);
  if (!offer) throw notFound('العرض مش موجود.');
  if (offer.supplier.toString() !== req.user._id.toString()) throw forbidden('العرض ده مش بتاعك.');
  return offer;
}

export async function deleteOffer(req, res) {
  const offer = await findOwnOffer(req);
  // Orders keep their own snapshot (item, unit, price), so deleting the offer
  // never changes existing orders or invoices.
  await Offer.deleteOne({ _id: offer._id });
  res.json({ ok: true });
}

const pctChange = (from, to) => Math.round(((to - from) / from) * 1000) / 10;

/**
 * Supplier changes an offer's price.
 * - pending offer: price updated directly (the whole offer is still under review).
 * - approved offer: the new price waits for admin approval; the offer stays
 *   live at its current price meanwhile.
 * Existing orders keep their snapshotted price either way.
 */
export async function requestPriceChange(req, res) {
  const offer = await findOwnOffer(req);
  const newPrice = req.body.price;
  if (offer.status === 'rejected') throw conflict('العرض ده مرفوض. ضيف عرض جديد بالسعر الجديد.');

  const itemName = (await MasterItem.findById(offer.masterItem).select('name').lean())?.name || 'منتج';
  const supplierName = req.user.company || req.user.name;

  if (offer.status === 'pending') {
    offer.price = newPrice;
    await offer.save();
  } else {
    if (newPrice === offer.price) {
      if (offer.pendingPrice?.price) {
        offer.pendingPrice = undefined;
        await offer.save();
      }
    } else {
      offer.pendingPrice = { price: newPrice, requestedAt: new Date(), note: req.body.note || '' };
      await offer.save();
      const change = pctChange(offer.price, newPrice);
      await notifyAdmins(
        `💲 ${supplierName} طالب يغيّر سعر ${itemName} (فئة ${offer.classType}) من ${formatEGP(offer.price)} إلى ${formatEGP(newPrice)} (${change > 0 ? '+' : ''}${change}٪). راجعه من «العروض».`,
        '/admin/offers?tab=prices'
      );
    }
  }

  const populated = await Offer.findById(offer._id)
    .populate('masterItem', 'name image imageUrl')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address rating founder delivery')
    .lean();
  res.json({ offer: serializeOffer(populated) });
}

/**
 * Supplier updates many prices at once (e.g. the weekly steel/cement change).
 * Same rules as one offer: pending offers change directly, approved offers get
 * a price request for the admin, rejected offers are skipped.
 */
export async function bulkPriceChange(req, res) {
  const { changes, note } = req.body;
  const ids = changes.map((c) => c.id);
  const own = await Offer.find({ _id: { $in: ids }, supplier: req.user._id }).populate('masterItem', 'name image imageUrl');
  const byId = new Map(own.map((o) => [o._id.toString(), o]));
  const now = new Date();
  const result = { requested: 0, updated: 0, unchanged: 0, skipped: [] };
  const lines = [];

  for (const change of changes) {
    const offer = byId.get(change.id);
    if (!offer) {
      result.skipped.push({ id: change.id, reason: 'العرض مش موجود أو مش بتاعك.' });
      continue;
    }
    if (offer.status === 'rejected') {
      result.skipped.push({ id: change.id, reason: 'عرض مرفوض.' });
      continue;
    }
    if (offer.status === 'pending') {
      if (offer.price !== change.price) {
        offer.price = change.price;
        await offer.save();
        result.updated += 1;
      } else result.unchanged += 1;
      continue;
    }
    if (change.price === offer.price) {
      if (offer.pendingPrice?.price) {
        offer.pendingPrice = undefined;
        await offer.save();
      }
      result.unchanged += 1;
      continue;
    }
    offer.pendingPrice = { price: change.price, requestedAt: now, note: note || '' };
    await offer.save();
    result.requested += 1;
    const pct = pctChange(offer.price, change.price);
    lines.push(`${offer.masterItem?.name || 'منتج'} (${pct > 0 ? '+' : ''}${pct}٪)`);
  }

  if (result.requested > 0) {
    await notifyAdmins(
      `💲 ${req.user.company || req.user.name} طالب يغيّر أسعار ${result.requested} عرض: ${lines.slice(0, 5).join('، ')}${lines.length > 5 ? ' وغيرهم' : ''}. راجعها من «العروض».`,
      '/admin/offers?tab=prices'
    );
  }

  const offers = await Offer.find({ supplier: req.user._id })
    .populate('masterItem', 'name image imageUrl')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address rating founder delivery')
    .sort({ createdAt: -1 })
    .lean();
  res.json({ result, offers: offers.map((offer) => serializeOffer(offer)) });
}

/**
 * Supplier uploads the Excel template (parsed in the browser) in batches.
 * Products come only from the catalog id; name, category and unit are always
 * taken from the catalog. Per row (item + class):
 * - no offer yet (or only a rejected one): a new pending offer, reviewed by the admin;
 * - pending offer: price / specs / notes updated directly (still under review);
 * - approved offer: same rule as a price change: a request for the admin,
 *   the offer stays live at its current price.
 */
export async function importOffers(req, res) {
  const warehouse = pickWarehouse(req.user, req.body.warehouseId);
  if (!warehouse) throw badRequest(req.body.warehouseId ? 'المخزن ده مش موجود.' : 'لازم تضيف مخزن واحد على الأقل من صفحة البروفايل قبل ما تضيف عروض.');
  const { rows } = req.body;
  const ids = [...new Set(rows.map((r) => r.masterItemId))];
  const [items, existing] = await Promise.all([
    MasterItem.find({ _id: { $in: ids } }).populate('category', 'name').lean(),
    // Offers of this warehouse (one offer per product and class per warehouse).
    Offer.find({ supplier: req.user._id, masterItem: { $in: ids }, status: { $ne: 'rejected' }, warehouse: warehouse._id }).sort({ createdAt: -1 })
  ]);
  const itemById = new Map(items.map((i) => [i._id.toString(), i]));
  const offerByKey = new Map();
  existing.forEach((o) => {
    const key = `${o.masterItem}:${o.classType}`;
    if (!offerByKey.has(key)) offerByKey.set(key, o); // newest wins
  });

  const now = new Date();
  const result = { created: 0, updated: 0, requested: 0, unchanged: 0, skipped: [] };
  const requestedLines = [];
  const seen = new Set();

  for (const row of rows) {
    const item = itemById.get(row.masterItemId);
    if (!item || !item.category) {
      result.skipped.push({ masterItemId: row.masterItemId, reason: 'المنتج مش موجود في الكتالوج.' });
      continue;
    }
    const key = `${row.masterItemId}:${row.classType}`;
    if (seen.has(key)) {
      result.skipped.push({ masterItemId: row.masterItemId, name: item.name, reason: 'متكرر بنفس الفئة.' });
      continue;
    }
    seen.add(key);
    const material = row.material || item.name;
    const offer = offerByKey.get(key);

    if (!offer) {
      const created = await Offer.create({
        ...warehouseFields(warehouse),
        supplier: req.user._id,
        masterItem: item._id,
        category: item.category._id,
        classType: row.classType,
        material,
        price: row.price,
        unit: item.defaultUnit,
        description: row.description || '',
        ...(row.stock !== undefined ? { stock: roundQuantity(row.stock), stockIn: roundQuantity(row.stock) } : {}),
        status: 'pending',
        active: true
      });
      if (row.stock !== undefined) await logMove({ ...created.toObject(), masterItem: item }, 'opening', created.stock).catch(() => null);
      offerByKey.set(key, created);
      result.created += 1;
      continue;
    }

    if (offer.status === 'pending') {
      let changed = false;
      if (offer.price !== row.price) {
        offer.price = row.price;
        changed = true;
      }
      if (row.material && offer.material !== row.material) {
        offer.material = row.material;
        changed = true;
      }
      if (row.description && offer.description !== row.description) {
        offer.description = row.description;
        changed = true;
      }
      if (changed) {
        await offer.save();
        result.updated += 1;
      } else result.unchanged += 1;
      continue;
    }

    // Approved: only the price can change, and only through the admin.
    if (row.price === offer.price) {
      result.unchanged += 1;
      continue;
    }
    if (offer.pendingPrice?.price === row.price) {
      result.unchanged += 1;
      continue;
    }
    offer.pendingPrice = { price: row.price, requestedAt: now, note: 'من ملف Excel' };
    await offer.save();
    result.requested += 1;
    const pct = pctChange(offer.price, row.price);
    requestedLines.push(`${item.name} (${pct > 0 ? '+' : ''}${pct}٪)`);
  }

  const who = req.user.company || req.user.name;
  if (result.created > 0) {
    await notifyAdmins(`📥 ${who} رفع ${result.created} عرض جديد من ملف Excel مستنيين المراجعة.`, '/admin/offers?status=pending');
  }
  if (result.requested > 0) {
    await notifyAdmins(
      `💲 ${who} طالب يغيّر أسعار ${result.requested} عرض من ملف Excel: ${requestedLines.slice(0, 5).join('، ')}${requestedLines.length > 5 ? ' وغيرهم' : ''}. راجعها من «العروض».`,
      '/admin/offers?tab=prices'
    );
  }
  res.json({ result });
}

/** Supplier withdraws a price change that is still waiting for approval. */
export async function cancelPriceChange(req, res) {
  const offer = await findOwnOffer(req);
  await Offer.updateOne({ _id: offer._id }, { $unset: { pendingPrice: 1 } });
  res.json({ ok: true });
}

export async function setOfferActive(req, res) {
  const offer = await findOwnOffer(req);
  if (offer.status === 'rejected') throw conflict('العرض ده مرفوض، مينفعش تفعّله.');
  offer.active = req.body.active;
  await offer.save();
  res.json({ ok: true, active: offer.active });
}

/**
 * Contractor browsing: approved + active offers from approved suppliers only.
 * When lat/lng are provided, suppliers are ranked with MongoDB $geoNear on the
 * 2dsphere index and every offer carries its distance in km.
 */
export async function browseOffers(req, res) {
  const q = req.validatedQuery;
  const hasLocation = typeof q.lat === 'number' && typeof q.lng === 'number';
  if ((q.lat === undefined) !== (q.lng === undefined)) {
    throw badRequest('لازم تبعت خط العرض وخط الطول مع بعض.');
  }

  // Distance is from each offer's warehouse.
  const site = hasLocation ? { lat: q.lat, lng: q.lng } : null;
  const rows = await User.find({ role: 'supplier', status: 'approved' }).select('_id').lean();
  const supplierIds = rows.map((row) => row._id);

  // An offer shows only once its warehouse stock is set (out of stock still shows, as «نفد»).
  const filter = { status: 'approved', active: true, stock: { $ne: null }, supplier: { $in: supplierIds } };
  if (q.category) filter.category = q.category;
  if (q.masterItem) filter.masterItem = q.masterItem;
  if (q.classType) filter.classType = q.classType;
  if (q.brand) filter.brand = new RegExp(`^${q.brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  if (q.minPrice !== undefined || q.maxPrice !== undefined) {
    filter.price = {};
    if (q.minPrice !== undefined) filter.price.$gte = q.minPrice;
    if (q.maxPrice !== undefined) filter.price.$lte = q.maxPrice;
  }

  const rawOffers = await Offer.find(filter)
    .populate('masterItem', 'name image imageUrl')
    .populate('category', 'name icon')
    .populate('supplier', 'name company address status rating founder delivery location')
    .lean();

  let offers = rawOffers
    .filter((offer) => offer.masterItem && offer.supplier && offer.supplier.status === 'approved')
    .map((offer) => {
      const from = site ? offerOrigin(offer) : null;
      return serializeOffer(offer, site ? { distanceKm: from ? roundKm(haversineKm(from, site)) : undefined } : {});
    });

  const sort = hasLocation && q.sort === 'nearest' ? 'nearest' : q.sort === 'nearest' ? 'price_asc' : q.sort;
  const sorters = {
    nearest: (a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.price - b.price,
    price_asc: (a, b) => a.price - b.price || a.itemName.localeCompare(b.itemName, 'ar'),
    price_desc: (a, b) => b.price - a.price || a.itemName.localeCompare(b.itemName, 'ar'),
    newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    // Rated suppliers first (best score), then unrated; cheapest breaks ties.
    rating: (a, b) => (b.supplier.rating?.score ?? 0) - (a.supplier.rating?.score ?? 0) || a.price - b.price
  };
  offers.sort(sorters[sort] || sorters.price_asc);

  const analysis = buildPriceAnalysis(offers, { locationActive: hasLocation && sort === 'nearest' });
  offers = offers.map((offer) => ({ ...offer, badges: analysis.badges[offer.id] || [] }));

  res.json({
    offers,
    analysis: {
      items: analysis.items,
      comparableCount: analysis.comparableCount,
      summaryMessage: analysis.summaryMessage
    },
    locationActive: hasLocation && sort === 'nearest',
    sort
  });
}

/** Supplier sets or clears the brand on one of his offers (no review needed: it's a label). */
export async function setOfferBrand(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('العرض مش موجود.');
  const offer = await Offer.findOne({ _id: req.params.id, supplier: req.user._id });
  if (!offer) throw notFound('العرض مش موجود.');
  offer.brand = req.body.brand || '';
  await offer.save();
  res.json({ brand: offer.brand });
}

/** Supplier dashboard numbers. */
export async function supplierSummary(req, res) {
  const supplierId = req.user._id;
  const [offerCounts, orderCounts] = await Promise.all([
    Offer.aggregate([{ $match: { supplier: supplierId } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Order.aggregate([
      { $match: { supplier: supplierId } },
      { $group: { _id: '$status', count: { $sum: 1 }, value: { $sum: { $ifNull: ['$finalInvoice', 0] } } } }
    ])
  ]);
  const offers = { pending: 0, approved: 0, rejected: 0 };
  offerCounts.forEach((row) => {
    offers[row._id] = row.count;
  });
  const orders = { pending: 0, confirmed: 0, completed: 0, rejected: 0 };
  let completedValue = 0;
  orderCounts.forEach((row) => {
    orders[row._id] = row.count;
    if (row._id === 'completed') completedValue = row.value;
  });
  const me = await User.findById(supplierId).select('rating').lean();
  res.json({ offers, orders, completedValue, rating: publicRating(me?.rating), ratingMinimum: MIN_COMPLETED });
}

/** Supplier moves one of his offers to another of his warehouses. */
export async function setOfferWarehouse(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('العرض مش موجود.');
  const w = pickWarehouse(req.user, req.body.warehouseId);
  if (!w) throw badRequest('المخزن ده مش موجود.');
  const offer = await Offer.findOneAndUpdate({ _id: req.params.id, supplier: req.user._id }, { $set: warehouseFields(w) }, { new: true });
  if (!offer) throw notFound('العرض مش موجود.');
  res.json({ warehouse: { id: String(w._id), name: w.name } });
}

/** Supplier: full analysis of each warehouse (offers, coverage, missing products, orders). */
export async function warehousesAnalysis(req, res) {
  res.json(await analyzeWarehouses(req.user));
}

/** Supplier: goods came in (add) or counted the warehouse (set). */
export async function setOfferStock(req, res) {
  const offer = await findOwnOffer(req);
  if (offer.status === 'rejected') throw conflict('العرض ده مرفوض.');
  const updated = await changeStock(offer, req.body.mode, req.body.quantity, req.body.note || '');
  const populated = await Offer.findById(updated._id).populate('masterItem', 'name image imageUrl').populate('category', 'name icon').populate('supplier', 'name company address rating founder delivery').lean();
  res.json({ offer: serializeOffer(populated) });
}

/** Supplier: latest stock movements, optionally for one warehouse. */
export async function listStockMoves(req, res) {
  const filter = { supplier: req.user._id };
  if (req.query.warehouse && mongoose.isValidObjectId(req.query.warehouse)) filter.warehouse = req.query.warehouse;
  const moves = await StockMove.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  res.json({
    moves: moves.map((m) => ({
      id: String(m._id),
      itemName: m.itemName,
      classType: m.classType,
      unit: m.unit,
      kind: m.kind,
      change: m.change,
      balance: m.balance,
      order: m.order ? String(m.order) : null,
      note: m.note || '',
      createdAt: m.createdAt
    }))
  });
}
