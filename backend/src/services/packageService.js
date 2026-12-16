import { Package, MasterItem, Offer, User } from '../models/index.js';
import { imageRef } from '../models/MasterItem.js';
import { fromPoint } from '../utils/geo.js';
import { getRates, quoteTransport } from './transportService.js';
import { offerOrigin } from './warehouseService.js';
import { notFound } from '../utils/AppError.js';

/** Starter packages; items are matched to the catalog by exact name, missing ones skipped. */
const STARTER = [
  {
    slug: 'bathroom',
    name: 'تشطيب حمام',
    description: 'سيراميك أرضيات وحوائط، ومونة التركيب، والأدوات الصحية الأساسية.',
    basis: { label: 'مساحة أرضية الحمام', unit: 'م²', default: 5, min: 2, max: 20, step: 0.5 },
    items: [
      ['سيراميك أرضيات', 1.1, 0, 'الأرضية + ١٠٪ هالك'],
      ['سيراميك حوائط', 3.3, 0, 'الحيطان لحد السقف تقريبًا'],
      ['اسمنت', 0.65, 0, 'لتركيب السيراميك'],
      ['رمل', 0.05, 0, 'للمونة'],
      ['سيفون تواليت', 0, 1],
      ['حوض فوق الرخام 60 سم', 0, 1],
      ['خلاط حوض كروم قصير', 0, 1],
      ['خلاط دفن 2 مخرج بالجسم كروم', 0, 1, 'للدش']
    ]
  },
  {
    slug: 'paint',
    name: 'دهان شقة',
    description: 'معجون ودهان بلاستيك وشين للحيطان والسقف، ودهان زيتي للأبواب.',
    basis: { label: 'مساحة الشقة', unit: 'م²', default: 100, min: 30, max: 400, step: 5 },
    items: [
      ['معجون حوائط', 0.2, 0, 'وشّين معجون'],
      ['دهان بلاستيك', 0.6, 0, 'وشّين دهان'],
      ['دهان زيتي', 0, 4, 'للأبواب والشبابيك']
    ]
  },
  {
    slug: 'floor-tiles',
    name: 'سيراميك أرضيات',
    description: 'سيراميك أرضية أي أوضة أو صالة، ومعاه الأسمنت والرمل.',
    basis: { label: 'المساحة', unit: 'م²', default: 25, min: 5, max: 300, step: 1 },
    items: [
      ['سيراميك أرضيات', 1.1, 0, 'المساحة + ١٠٪ هالك'],
      ['اسمنت', 0.25, 0],
      ['رمل', 0.04, 0]
    ]
  },
  {
    slug: 'electric',
    name: 'تأسيس كهرباء شقة',
    description: 'سلك ومفاتيح وبرايز وعلب ولوحة توزيع.',
    basis: { label: 'عدد الأوض', unit: 'أوضة', default: 3, min: 1, max: 8, step: 1 },
    items: [
      ['كابل كهرباء 2.5 مم', 60, 20],
      ['مفتاح إنارة', 3, 2],
      ['بريزة كهرباء', 4, 3],
      ['علبة ماجيك', 7, 5],
      ['لوحة توزيع كهرباء', 0, 1]
    ]
  }
];

/** Creates the starter packages once (if there are none yet). */
export async function seedStarterPackages() {
  if (await Package.estimatedDocumentCount()) return;
  const names = STARTER.flatMap((p) => p.items.map((i) => i[0]));
  const found = await MasterItem.find({ name: { $in: names } }).select('name').lean();
  const byName = new Map(found.map((m) => [m.name, m._id]));
  let order = 0;
  for (const p of STARTER) {
    const items = p.items
      .filter(([name]) => byName.has(name))
      .map(([name, perUnit, fixed, note]) => ({ masterItem: byName.get(name), perUnit, fixed, note: note || '' }));
    if (!items.length) continue;
    await Package.create({ ...p, items, order: (order += 1) });
  }
}

function roundQty(q, unit) {
  if (!(q > 0)) return 0;
  // Loose material and tons by tenths; everything else in whole units.
  if (/متر مكعب|م³|م3|طن/.test(unit || '')) return Math.ceil(q * 10 - 1e-9) / 10;
  return Math.ceil(q - 1e-9);
}

export function packageView(p) {
  return {
    id: String(p._id),
    slug: p.slug,
    name: p.name,
    description: p.description,
    basis: p.basis,
    active: p.active,
    order: p.order,
    items: (p.items || []).map((i) => ({
      masterItemId: String(i.masterItem?._id || i.masterItem),
      name: i.masterItem?.name || '',
      unit: i.masterItem?.defaultUnit || '',
      imageId: i.masterItem ? imageRef(i.masterItem) : null,
      perUnit: i.perUnit,
      fixed: i.fixed,
      note: i.note
    })),
    imageId: (p.items || []).map((i) => (i.masterItem ? imageRef(i.masterItem) : null)).find(Boolean) || null
  };
}

export async function listPackages({ all = false } = {}) {
  const list = await Package.find(all ? {} : { active: true })
    .sort({ order: 1, createdAt: 1 })
    .populate('items.masterItem', 'name defaultUnit image imageUrl')
    .lean();
  return list.map(packageView);
}

/**
 * Prices a package for a size: the quantity of each item, every supplier
 * warehouse that sells them (with its total and how many items it has),
 * and each item's offers, so the customer can pick.
 */
export async function quotePackage(slug, size, location) {
  const pkg = await Package.findOne({ slug, active: true }).populate('items.masterItem', 'name defaultUnit unitTons image imageUrl').lean();
  if (!pkg) throw notFound('الباقة دي مش موجودة.');
  const s = Math.min(pkg.basis.max || 1e6, Math.max(pkg.basis.min || 0, Number(size) || pkg.basis.default));
  const lines = pkg.items
    .filter((i) => i.masterItem)
    .map((i) => ({
      masterItemId: String(i.masterItem._id),
      name: i.masterItem.name,
      unit: i.masterItem.defaultUnit,
      unitTons: i.masterItem.unitTons,
      itemName: i.masterItem.name,
      imageId: imageRef(i.masterItem),
      note: i.note,
      quantity: roundQty(i.perUnit * s + i.fixed, i.masterItem.defaultUnit)
    }))
    .filter((l) => l.quantity > 0);

  const approvedSuppliers = await User.find({ role: 'supplier', status: 'approved' }).select('_id name company rating location warehouses').lean();
  const supplierById = new Map(approvedSuppliers.map((u) => [String(u._id), u]));
  const offers = await Offer.find({
    masterItem: { $in: lines.map((l) => l.masterItemId) },
    status: 'approved',
    active: true,
    stock: { $ne: null },
    supplier: { $in: approvedSuppliers.map((u) => u._id) }
  }).lean();

  const to = location ? { lat: Number(location.lat), lng: Number(location.lng) } : null;
  const rates = await getRates();

  // Each supplier warehouse = one place to buy from.
  const places = new Map();
  for (const o of offers) {
    const sup = supplierById.get(String(o.supplier));
    const key = `${o.supplier}:${o.warehouse || 'main'}`;
    if (!places.has(key)) {
      places.set(key, {
        key,
        supplierName: sup.company || sup.name,
        rating: sup.rating?.score ?? null,
        ratingCount: sup.rating?.count ?? 0,
        warehouseName: o.warehouseName || 'المخزن الرئيسي',
        origin: offerOrigin(o, sup),
        offers: new Map()
      });
    }
    const place = places.get(key);
    const line = lines.find((l) => l.masterItemId === String(o.masterItem));
    const available = Math.max(0, (o.stock || 0) - (o.reserved || 0));
    if (available < line.quantity) continue; // not enough in this warehouse
    const prev = place.offers.get(line.masterItemId);
    if (!prev || o.price < prev.price) place.offers.set(line.masterItemId, { offerId: String(o._id), price: o.price, classType: o.classType, available });
  }

  const options = [...places.values()]
    .map((p) => {
      const picked = lines.filter((l) => p.offers.has(l.masterItemId)).map((l) => ({ ...l, ...p.offers.get(l.masterItemId) }));
      if (!picked.length) return null;
      const goods = Math.round(picked.reduce((sum, l) => sum + l.price * l.quantity, 0));
      const transport = to && p.origin ? quoteTransport(rates, picked, p.origin, to) : null;
      return {
        key: p.key,
        supplierName: p.supplierName,
        rating: p.rating,
        ratingCount: p.ratingCount,
        warehouseName: p.warehouseName,
        distanceKm: transport?.distanceKm ?? null,
        covers: picked.length,
        missing: lines.length - picked.length,
        goods,
        transport: transport ? { amount: transport.amount, vehicle: transport.vehicle, trips: transport.trips } : null,
        total: goods + (transport?.amount || 0),
        lines: picked.map((l) => ({ masterItemId: l.masterItemId, offerId: l.offerId, price: l.price, quantity: l.quantity, classType: l.classType }))
      };
    })
    .filter(Boolean)
    // Complete packages first, then the cheapest.
    .sort((a, b) => a.missing - b.missing || a.total - b.total);

  return {
    package: { slug: pkg.slug, name: pkg.name, description: pkg.description, basis: pkg.basis },
    size: s,
    lines: lines.map(({ unitTons, itemName, ...l }) => l),
    options: options.slice(0, 8)
  };
}
