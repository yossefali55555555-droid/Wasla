import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { connectDB } from '../config/db.js';
import { generateDeliveryPin } from './deliverySeal.js';
import { backfillSupplierRatings } from './supplierRating.js';
import { User, Category, MasterItem, Offer, Order, Notification, Upload, RateLimit, PushSubscription, AppSetting, PasswordReset, OrderMessage, WaDraft } from '../models/index.js';
import { SEED_CATALOG } from './seedData.js';
import { backfillWarehouses } from './warehouseService.js';
import { seedStarterPackages } from './packageService.js';

export const BCRYPT_ROUNDS = 12;

/**
 * Upserts every seed category and master item. Safe to run any number of times:
 * existing documents are matched by name and never duplicated.
 */
export async function seedCatalog() {
  let createdCategories = 0;
  let createdItems = 0;

  for (const categoryData of SEED_CATALOG) {
    const categoryResult = await Category.findOneAndUpdate(
      { name: categoryData.name },
      { $setOnInsert: { name: categoryData.name, icon: categoryData.icon } },
      { upsert: true, new: true, includeResultMetadata: true }
    );
    const category = categoryResult.value;
    if (!categoryResult.lastErrorObject?.updatedExisting) createdCategories += 1;

    for (const item of categoryData.items) {
      const itemResult = await MasterItem.findOneAndUpdate(
        { category: category._id, name: item.name },
        { $setOnInsert: { category: category._id, name: item.name, defaultUnit: item.unit } },
        { upsert: true, new: true, includeResultMetadata: true }
      );
      if (!itemResult.lastErrorObject?.updatedExisting) createdItems += 1;
    }
  }

  return { createdCategories, createdItems };
}

/**
 * Creates the admin defined by ADMIN_EMAIL / ADMIN_PASSWORD if it does not exist.
 * With resetPassword=true the existing admin's password is replaced.
 */
export async function ensureAdmin({ resetPassword = false } = {}) {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
    return { status: 'skipped', reason: 'ADMIN_EMAIL or ADMIN_PASSWORD not set' };
  }
  if (env.ADMIN_PASSWORD.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters.');
  }

  const existing = await User.findOne({ email: env.ADMIN_EMAIL }).select('+passwordHash');
  if (existing) {
    const updates = {};
    if (existing.role !== 'admin') updates.role = 'admin';
    if (existing.status !== 'approved') updates.status = 'approved';
    if (resetPassword) updates.passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, BCRYPT_ROUNDS);
    if (Object.keys(updates).length > 0) {
      await User.updateOne({ _id: existing._id }, { $set: updates });
      return { status: 'updated', email: env.ADMIN_EMAIL };
    }
    return { status: 'exists', email: env.ADMIN_EMAIL };
  }

  const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, BCRYPT_ROUNDS);
  try {
    await User.create({
      role: 'admin',
      name: env.ADMIN_NAME,
      company: 'وصلة',
      phone: env.ADMIN_PHONE,
      email: env.ADMIN_EMAIL,
      passwordHash,
      status: 'approved',
      statusChangedAt: new Date()
    });
  } catch (error) {
    // Two cold starts racing each other: the other one already created the admin.
    if (error && error.code === 11000) return { status: 'exists', email: env.ADMIN_EMAIL };
    throw error;
  }
  return { status: 'created', email: env.ADMIN_EMAIL };
}

export async function syncAllIndexes() {
  const models = [User, Category, MasterItem, Offer, Order, Notification, Upload, RateLimit, PushSubscription, AppSetting, PasswordReset, OrderMessage, WaDraft];
  for (const model of models) {
    await model.init();
  }
}

/** Confirmed orders from before delivery PINs existed get one. */
export async function backfillDeliveryPins() {
  const orders = await Order.find({ status: 'confirmed', deliveryPin: { $exists: false } }).select('_id').limit(500).lean();
  for (const { _id } of orders) {
    await Order.updateOne({ _id, deliveryPin: { $exists: false } }, { $set: { deliveryPin: generateDeliveryPin(), deliveryPinFailures: 0 } });
  }
}

// Runs once per serverless instance: make sure indexes (incl. 2dsphere) exist,
// the admin exists, and the catalog is not empty on a brand-new database.
const globalKey = '__waslaBootstrap';

export function ensureBootstrapped() {
  if (!globalThis[globalKey]) {
    globalThis[globalKey] = (async () => {
      await connectDB();
      await syncAllIndexes();
      await ensureAdmin();
      await backfillDeliveryPins();
      await backfillSupplierRatings();
      await backfillWarehouses();
      const categoryCount = await Category.estimatedDocumentCount();
      if (categoryCount === 0) {
        await seedCatalog();
      }
      // Home-customer packages: a starting set the admin can edit.
      await seedStarterPackages().catch((error) => console.error('[bootstrap] packages:', error.message));
    })().catch((error) => {
      globalThis[globalKey] = null;
      throw error;
    });
  }
  return globalThis[globalKey];
}

export function resetBootstrapState() {
  globalThis[globalKey] = null;
}
