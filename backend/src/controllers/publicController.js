import mongoose from 'mongoose';
import { Category, Offer, User, MasterItem, CatalogImage, publicDelivery, transportEstimate, imageRef } from '../models/index.js';
import { publicRating } from '../services/supplierRating.js';
import { haversineKm, fromPoint, roundKm } from '../utils/geo.js';
import { notFound } from '../utils/AppError.js';

/**
 * Public "today's prices": for each catalog product, the lowest, average and
 * highest price of live offers from approved suppliers. Shown only when at
 * least two suppliers price it, so no single supplier's price is exposed.
 * Demo accounts are left out. No supplier names.
 */
const MIN_SUPPLIERS = 2;
let cache = { at: 0, body: null };
const TTL_MS = 10 * 60 * 1000;

export async function dailyPrices(req, res) {
  res.set('Cache-Control', 'public, max-age=300');
  if (cache.body && Date.now() - cache.at < TTL_MS) return res.json(cache.body);

  const suppliers = await User.find({ role: 'supplier', status: 'approved', isDemo: { $ne: true } }).select('_id').lean();
  const rows = await Offer.aggregate([
    { $match: { status: 'approved', active: true, supplier: { $in: suppliers.map((s) => s._id) } } },
    // One price per supplier per product: their lowest.
    { $group: { _id: { item: '$masterItem', supplier: '$supplier' }, price: { $min: '$price' }, unit: { $first: '$unit' }, category: { $first: '$category' } } },
    {
      $group: {
        _id: '$_id.item',
        min: { $min: '$price' },
        max: { $max: '$price' },
        avg: { $avg: '$price' },
        suppliers: { $sum: 1 },
        unit: { $first: '$unit' },
        category: { $first: '$category' }
      }
    },
    { $match: { suppliers: { $gte: MIN_SUPPLIERS } } },
    { $lookup: { from: 'masteritems', localField: '_id', foreignField: '_id', as: 'item' } },
    { $unwind: '$item' }
  ]);
  const categories = await Category.find({ _id: { $in: [...new Set(rows.map((r) => String(r.category)))] } }).lean();
  const catById = new Map(categories.map((c) => [String(c._id), c]));
  const round = (v) => Math.round(v * 100) / 100;

  const groups = new Map();
  rows.forEach((r) => {
    const cat = catById.get(String(r.category));
    const key = cat ? String(cat._id) : 'other';
    if (!groups.has(key)) groups.set(key, { id: key, name: cat?.name || 'تاني', icon: cat?.icon || '', items: [] });
    groups.get(key).items.push({
      id: String(r._id),
      name: r.item.name,
      unit: r.unit || r.item.defaultUnit || '',
      min: round(r.min),
      avg: round(r.avg),
      max: round(r.max),
      suppliers: r.suppliers,
      imageId: imageRef(r.item)
    });
  });
  // Steel and cement first: that's what people look up.
  const weight = (name) => (/حديد/.test(name) ? 0 : /بناء|اسمنت|أسمنت/.test(name) ? 1 : 2);
  const list = [...groups.values()]
    .map((g) => ({ ...g, items: g.items.sort((a, b) => a.name.localeCompare(b.name, 'ar')) }))
    .sort((a, b) => weight(a.name) - weight(b.name) || a.name.localeCompare(b.name, 'ar'));

  const body = { updatedAt: new Date().toISOString(), minSuppliers: MIN_SUPPLIERS, categories: list };
  cache = { at: Date.now(), body };
  res.json(body);
}

/** Name behind an invite code, for "invited by …" on the sign-up page. */
export async function inviteInfo(req, res) {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) return res.json({ valid: false });
  const user = await User.findOne({ inviteCode: code, status: 'approved' }).select('name company role').lean();
  res.json(user ? { valid: true, name: user.company || user.name, role: user.role } : { valid: false });
}

/** Product photo, public. A replaced photo gets a new id, so cache it for good. */
export async function catalogImage(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('الصورة مش موجودة.');
  const img = await CatalogImage.findById(req.params.id).select('+data contentType').lean();
  if (!img || !img.data) throw notFound('الصورة مش موجودة.');
  const buffer = Buffer.isBuffer(img.data) ? img.data : Buffer.from(img.data.buffer || img.data);
  res.set({
    'Content-Type': img.contentType,
    'Content-Length': String(buffer.length),
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(buffer);
}

/**
 * Public catalog: every product with live offers, each offer without the
 * supplier's name or contact (visitors only look; ordering needs an account).
 * With ?lat&lng the distance and the transport estimate are filled in.
 */
let catalogCache = { at: 0, body: null };
export async function publicCatalog(req, res) {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const site = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  if (!site && catalogCache.body && Date.now() - catalogCache.at < TTL_MS) {
    res.set('Cache-Control', 'public, max-age=300');
    return res.json(catalogCache.body);
  }

  const suppliers = await User.find({ role: 'supplier', status: 'approved', isDemo: { $ne: true } })
    .select('location rating delivery')
    .lean();
  const supplierById = new Map(suppliers.map((s) => [String(s._id), s]));
  const offers = await Offer.find({ status: 'approved', active: true, stock: { $ne: null }, supplier: { $in: suppliers.map((s) => s._id) } })
    .select('masterItem category classType material brand price unit supplier location')
    .lean();
  const itemIds = [...new Set(offers.map((o) => String(o.masterItem)))];
  const [items, categories] = await Promise.all([
    MasterItem.find({ _id: { $in: itemIds } }).select('name defaultUnit category image imageUrl').lean(),
    Category.find().select('name icon').lean()
  ]);
  const itemById = new Map(items.map((i) => [String(i._id), i]));
  const catById = new Map(categories.map((c) => [String(c._id), c]));

  const groups = new Map();
  const byItem = new Map();
  offers.forEach((o) => {
    const item = itemById.get(String(o.masterItem));
    const sup = supplierById.get(String(o.supplier));
    if (!item || !sup) return;
    const from = fromPoint(o.location) || fromPoint(sup.location);
    const distanceKm = site && from ? roundKm(haversineKm(from, site)) : undefined;
    const rating = publicRating(sup.rating);
    const entry = {
      id: String(o._id),
      _s: String(o.supplier),
      price: o.price,
      unit: o.unit,
      classType: o.classType,
      material: o.material || '',
      brand: o.brand || '',
      rating: rating ? { score: rating.score ?? null, completedOrders: rating.completedOrders || 0 } : null,
      delivery: publicDelivery(sup.delivery),
      ...(distanceKm !== undefined ? { distanceKm } : {}),
      transportEstimate: transportEstimate(sup.delivery, distanceKm)
    };
    const key = String(item._id);
    if (!byItem.has(key)) {
      const cat = catById.get(String(item.category));
      const catKey = cat ? String(cat._id) : 'other';
      if (!groups.has(catKey)) groups.set(catKey, { id: catKey, name: cat?.name || 'تاني', icon: cat?.icon || '', items: [] });
      const row = { id: key, name: item.name, unit: item.defaultUnit, imageId: imageRef(item), offers: [] };
      groups.get(catKey).items.push(row);
      byItem.set(key, row);
    }
    byItem.get(key).offers.push(entry);
  });

  const weight = (name) => (/حديد/.test(name) ? 0 : /بناء|اسمنت|أسمنت/.test(name) ? 1 : 2);
  const list = [...groups.values()]
    .map((g) => ({
      ...g,
      items: g.items
        .map((i) => {
          // Number suppliers per product (مورد ١، مورد ٢…) without exposing who they are.
          const sorted = i.offers.sort((a, b) => a.price - b.price);
          const nums = new Map();
          const offers = sorted.map(({ _s, ...o }) => {
            if (!nums.has(_s)) nums.set(_s, nums.size + 1);
            return { ...o, supplierNo: nums.get(_s) };
          });
          return { ...i, offers, supplierCount: nums.size, brands: [...new Set(offers.map((o) => o.brand).filter(Boolean))] };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'ar'))
    }))
    .sort((a, b) => weight(a.name) - weight(b.name) || a.name.localeCompare(b.name, 'ar'));

  const body = { updatedAt: new Date().toISOString(), located: Boolean(site), categories: list };
  if (!site) {
    catalogCache = { at: Date.now(), body };
    res.set('Cache-Control', 'public, max-age=300');
  } else {
    res.set('Cache-Control', 'private, no-store');
  }
  res.json(body);
}

/** Credits for product photos linked from free-license sources. */
export async function imageCredits(req, res) {
  const items = await MasterItem.find({ imageUrl: { $ne: '' }, 'imageCredit.license': { $exists: true } })
    .select('name imageUrl imageCredit')
    .sort({ name: 1 })
    .lean();
  const byUrl = new Map();
  items.forEach((i) => {
    if (!byUrl.has(i.imageUrl)) byUrl.set(i.imageUrl, { url: i.imageUrl, ...i.imageCredit, products: [] });
    byUrl.get(i.imageUrl).products.push(i.name);
  });
  res.set('Cache-Control', 'public, max-age=600');
  res.json({ credits: [...byUrl.values()] });
}
