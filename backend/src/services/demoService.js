import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { MasterItem, Notification, Offer, Order, OrderMessage, PasswordReset, PushSubscription, Upload, User } from '../models/index.js';
import { BCRYPT_ROUNDS } from './bootstrapService.js';
import { refreshSupplierRating } from './supplierRating.js';
import { toPoint } from '../utils/geo.js';
import { roundMoney } from '../utils/money.js';

/**
 * Demo data for trying Wasla: two suppliers in different areas with many
 * approved offers at different prices, and one contractor with a saved
 * site. Everything is flagged isDemo and removed together. Accounts get a
 * random password; the admin hands out set-password links instead.
 */

const DEMO_SUPPLIERS = [
  {
    key: 'supplier-1',
    name: 'مورد تجريبي ١',
    company: 'النور لمواد البناء (تجريبي)',
    email: 'demo-supplier-1@demo.wasla.app',
    phone: '01000000101',
    address: 'مدينة نصر، القاهرة',
    location: { lat: 30.0561, lng: 31.3301 },
    coverage: 0.85,
    seed: 11
  },
  {
    key: 'supplier-2',
    name: 'مورد تجريبي ٢',
    company: 'الأمل للتوريدات (تجريبي)',
    email: 'demo-supplier-2@demo.wasla.app',
    phone: '01000000102',
    address: 'السادس من أكتوبر، الجيزة',
    location: { lat: 29.9668, lng: 30.9375 },
    coverage: 0.75,
    seed: 23
  }
];

const DEMO_CONTRACTOR = {
  key: 'contractor',
  name: 'مقاول تجريبي',
  company: 'البناء الحديث للمقاولات (تجريبي)',
  email: 'demo-contractor@demo.wasla.app',
  phone: '01000000201',
  address: 'التجمع الخامس، القاهرة',
  site: { name: 'عمارة التجمع (تجريبي)', address: 'التجمع الخامس، القاهرة', location: { lat: 30.0074, lng: 31.4913 } }
};

// Deterministic 0..1 from a string (same prices on every run).
function unit01(text) {
  const h = crypto.createHash('sha256').update(text).digest();
  return h.readUInt32BE(0) / 0xffffffff;
}

/** Plausible starting price from the item's unit (demo only). */
function basePrice(item) {
  const u = String(item.defaultUnit || '');
  const r = unit01(`base:${item._id}`);
  const range = (min, max) => min + (max - min) * r;
  const name = String(item.name || '');
  if (/اسمنت|أسمنت/.test(name) && /طن/.test(u)) return range(3500, 4300);
  if (/طوب/.test(name)) return range(1.8, 3.5);
  if (/طن/.test(u)) return range(36000, 46000);
  if (/شيكار|كيس/.test(u)) return range(85, 140);
  if (/م³|مكعب/.test(u)) return range(280, 650);
  if (/م²|مربع/.test(u)) return range(160, 650);
  if (/لتر|جالون|بستل/.test(u)) return range(120, 900);
  if (/متر|م\b/.test(u)) return range(15, 220);
  if (/لفة|رول/.test(u)) return range(300, 2500);
  if (/كرتون|علبة/.test(u)) return range(150, 1200);
  return range(40, 1500);
}

export async function demoStatus() {
  const users = await User.find({ isDemo: true }).select('name company role email').lean();
  const offers = users.length ? await Offer.countDocuments({ supplier: { $in: users.map((u) => u._id) } }) : 0;
  return { exists: users.length > 0, users: users.map((u) => ({ id: u._id.toString(), name: u.name, company: u.company, role: u.role, email: u.email })), offers };
}

async function upsertUser(spec, role, adminId) {
  let user = await User.findOne({ email: spec.email });
  if (user && !user.isDemo) throw new Error(`الإيميل ${spec.email} مستخدم في حساب حقيقي.`);
  if (!user) {
    user = await User.create({
      role,
      name: spec.name,
      company: spec.company,
      phone: spec.phone,
      email: spec.email,
      passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString('base64url'), BCRYPT_ROUNDS),
      status: 'approved',
      statusChangedAt: new Date(),
      address: spec.address,
      paymentNumber: role === 'supplier' ? spec.phone : '',
      location: toPoint(spec.location || DEMO_CONTRACTOR.site.location),
      emailNotifications: false,
      isDemo: true,
      ...(role === 'contractor' ? { sites: [{ name: spec.site.name, address: spec.site.address, location: toPoint(spec.site.location) }] } : {})
    });
  }
  return user;
}

export async function createDemo(adminId) {
  const items = await MasterItem.find().select('_id name category defaultUnit').lean();
  if (!items.length) throw new Error('الكتالوج فاضي. ضيف منتجات الأول.');

  // Real market price where one exists, so demo prices stay near it.
  const market = await Offer.aggregate([{ $match: { status: 'approved' } }, { $group: { _id: '$masterItem', avg: { $avg: '$price' } } }]);
  const marketPrice = new Map(market.map((m) => [m._id.toString(), m.avg]));

  const suppliers = [];
  for (const spec of DEMO_SUPPLIERS) suppliers.push({ spec, user: await upsertUser(spec, 'supplier', adminId) });
  const contractor = await upsertUser(DEMO_CONTRACTOR, 'contractor', adminId);

  let created = 0;
  const now = new Date();
  for (const { spec, user } of suppliers) {
    const existing = new Set((await Offer.find({ supplier: user._id }).select('masterItem').lean()).map((o) => o.masterItem.toString()));
    const docs = [];
    for (const item of items) {
      const id = item._id.toString();
      if (existing.has(id)) continue;
      if (unit01(`${spec.key}:has:${id}`) > spec.coverage) continue; // not every supplier has everything
      const base = marketPrice.get(id) || basePrice(item);
      const factor = 0.9 + unit01(`${spec.key}:price:${id}`) * 0.22; // ±11% between suppliers
      docs.push({
        supplier: user._id,
        masterItem: item._id,
        category: item.category,
        classType: unit01(`${spec.key}:class:${id}`) > 0.35 ? 'A' : 'B',
        material: 'قياسي',
        price: Math.max(1, roundMoney(base * factor)),
        unit: item.defaultUnit,
        description: 'عرض تجريبي',
        stock: 1000,
        stockIn: 1000,
        status: 'approved',
        active: true,
        reviewedAt: now,
        reviewedBy: adminId
      });
    }
    if (docs.length) {
      await Offer.insertMany(docs);
      created += docs.length;
    }
    await refreshSupplierRating(user._id);
  }
  return { created, contractor, suppliers: suppliers.map((s) => s.user) };
}

/** Removes every demo account and everything attached to it. */
export async function deleteDemo() {
  const users = await User.find({ isDemo: true }).select('_id').lean();
  const ids = users.map((u) => u._id);
  if (!ids.length) return { users: 0, offers: 0, orders: 0 };
  const orders = await Order.find({ $or: [{ contractor: { $in: ids } }, { supplier: { $in: ids } }] }).select('_id supplier').lean();
  const orderIds = orders.map((o) => o._id);
  // Messages are immutable through the model; removing demo threads goes straight to the collection.
  await OrderMessage.collection.deleteMany({ order: { $in: orderIds } });
  await Upload.deleteMany({ order: { $in: orderIds } });
  await Order.deleteMany({ _id: { $in: orderIds } });
  const offers = await Offer.deleteMany({ supplier: { $in: ids } });
  await Promise.all([
    Notification.deleteMany({ user: { $in: ids } }),
    PushSubscription.deleteMany({ user: { $in: ids } }),
    PasswordReset.deleteMany({ user: { $in: ids } })
  ]);
  await User.deleteMany({ _id: { $in: ids }, isDemo: true });
  // Real suppliers who had orders with the demo contractor get their rating recomputed.
  const realSuppliers = [...new Set(orders.map((o) => o.supplier.toString()))].filter((s) => !ids.some((i) => i.toString() === s));
  for (const s of realSuppliers) await refreshSupplierRating(s);
  return { users: ids.length, offers: offers.deletedCount, orders: orderIds.length };
}
