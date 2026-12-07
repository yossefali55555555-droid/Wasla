import { Category, Offer, User } from '../models/index.js';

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
      suppliers: r.suppliers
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
