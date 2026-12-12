import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { AppSetting, MasterItem, Offer, Order, User, WaDraft } from '../models/index.js';
import { placeOrder } from './orderController.js';
import { serializeOrder } from '../utils/serialize.js';
import { toPoint, fromPoint } from '../utils/geo.js';
import { boqTokens, matchLine } from '../services/boqService.js';
import { BCRYPT_ROUNDS } from '../services/bootstrapService.js';
import { createResetLink, ADMIN_LINK_TTL_MS } from './passwordController.js';
import { badRequest, conflict, notFound } from '../utils/AppError.js';

/*
 * Ordering through WhatsApp without the paid WhatsApp API:
 *  1. The site opens a chat with Wasla's WhatsApp Business number, with the
 *     order written out and a short draft code (WS-XXXXX).
 *  2. A team member (admin or staff) opens the code, picks suppliers and
 *     places real orders in the contractor's account (createdVia: 'whatsapp').
 * The order statuses and the supplier's confirmation stay exactly as in the app.
 */

const NUMBER_KEY = 'whatsappNumber';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Digits only, Egyptian local numbers (01xxxxxxxxx) turned into 20xxxxxxxxxx. */
export function normalizeWhatsappNumber(raw) {
  let digits = String(raw || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^01\d{9}$/.test(digits)) digits = `2${digits}`;
  return digits;
}

async function readNumber() {
  const doc = await AppSetting.findOne({ key: NUMBER_KEY }).lean();
  return doc?.value || '';
}

// ── Number (public read, admin write) ─────────────────────────────────────

export async function publicWhatsapp(req, res) {
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ number: await readNumber() });
}

export async function setWhatsappNumber(req, res) {
  const number = normalizeWhatsappNumber(req.body.number);
  if (req.body.number && !/^\d{10,15}$/.test(number)) {
    throw badRequest('رقم الواتساب مش صحيح.', { fields: { number: 'اكتب الرقم كامل، مثلاً 01012345678.' } });
  }
  if (!number) await AppSetting.deleteOne({ key: NUMBER_KEY });
  else await AppSetting.updateOne({ key: NUMBER_KEY }, { $set: { value: number } }, { upsert: true });
  res.json({ number });
}

// ── Drafts ─────────────────────────────────────────────────────────────────

function newCode() {
  const bytes = crypto.randomBytes(5);
  return `WS-${[...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')}`;
}

/** Anyone (signed in or not) can leave a draft; the WhatsApp message carries its code. */
export async function createDraft(req, res) {
  const { source, lines = [], location, address, note } = req.body;
  const offerIds = lines.map((l) => l.offerId).filter(Boolean);
  const itemIds = lines.map((l) => l.masterItemId).filter(Boolean);
  const [offers, items] = await Promise.all([
    offerIds.length ? Offer.find({ _id: { $in: offerIds } }).select('_id masterItem').lean() : [],
    itemIds.length ? MasterItem.find({ _id: { $in: itemIds } }).select('_id').lean() : []
  ]);
  const offerById = new Map(offers.map((o) => [o._id.toString(), o]));
  const itemSet = new Set(items.map((i) => i._id.toString()));

  const clean = lines.map((l) => {
    const offer = l.offerId ? offerById.get(l.offerId) : null;
    const masterItem = offer?.masterItem || (l.masterItemId && itemSet.has(l.masterItemId) ? l.masterItemId : undefined);
    return { offer: offer?._id, masterItem, name: l.name, quantity: l.quantity, unit: l.unit || '' };
  });
  const contractor = req.user?.role === 'contractor' && req.user.status === 'approved' ? req.user._id : undefined;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const draft = await WaDraft.create({
        code: newCode(),
        source,
        lines: clean,
        contractor,
        location: location ? toPoint(location) : undefined,
        address: address || '',
        note: note || ''
      });
      return res.status(201).json({ code: draft.code });
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
  }
  throw conflict('حصلت مشكلة، جرّب تاني.');
}

const contractorOut = (u) =>
  u ? { id: u._id.toString(), name: u.name, company: u.company || '', phone: u.phone || '', email: u.email || '', status: u.status } : null;

/** A team member opens a draft by its code: lines are matched to catalog products. */
export async function getDraft(req, res) {
  const code = String(req.params.code || '').trim().toUpperCase().replace(/^WS-?/, 'WS-');
  const draft = await WaDraft.findOne({ code }).populate('contractor', 'name company phone email status role').lean();
  if (!draft) throw notFound('مفيش طلب بالكود ده. اتأكد من الكود اللي في رسالة الواتساب.');

  const needMatch = draft.lines.some((l) => !l.masterItem);
  let catalog = [];
  if (needMatch) {
    catalog = await MasterItem.find().populate('category', 'name').lean();
    catalog.forEach((it) => {
      it.categoryName = it.category?.name || '';
      it._tokens = boqTokens(it.name);
    });
  }
  const ids = draft.lines.map((l) => l.masterItem).filter(Boolean);
  const known = new Map((await MasterItem.find({ _id: { $in: ids } }).select('name defaultUnit').lean()).map((i) => [i._id.toString(), i]));

  const lines = draft.lines.map((l) => {
    let item = l.masterItem ? known.get(l.masterItem.toString()) : null;
    let confidence = item ? 'exact' : 'none';
    if (!item && catalog.length) {
      const m = matchLine(l.name, catalog);
      if (m.best) {
        item = m.best;
        confidence = m.confidence;
      }
    }
    return {
      name: l.name,
      quantity: l.quantity,
      unit: l.unit || '',
      offerId: l.offer ? l.offer.toString() : null,
      masterItem: item ? { id: item._id.toString(), name: item.name, unit: item.defaultUnit } : null,
      confidence
    };
  });

  res.json({
    draft: {
      code: draft.code,
      source: draft.source,
      lines,
      contractor: draft.contractor?.role === 'contractor' ? contractorOut(draft.contractor) : null,
      location: fromPoint(draft.location),
      address: draft.address || '',
      note: draft.note || '',
      usedAt: draft.usedAt || null,
      orderIds: (draft.orders || []).map(String),
      createdAt: draft.createdAt
    }
  });
}

// ── Contractors ────────────────────────────────────────────────────────────

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function searchContractors(req, res) {
  const q = String(req.query.q || '').trim();
  if (q.length < 3) return res.json({ contractors: [] });
  const digits = normalizeWhatsappNumber(q);
  const re = new RegExp(escapeRegex(q), 'i');
  const or = [{ name: re }, { company: re }, { email: re }];
  if (digits.length >= 4) {
    // Phones are stored as typed (01…); match the last digits either way.
    const tail = digits.slice(-9);
    or.push({ phone: new RegExp(escapeRegex(tail)) });
  }
  const contractors = await User.find({ role: 'contractor', $or: or }).select('name company phone email status').limit(10).lean();
  res.json({ contractors: contractors.map(contractorOut) });
}

/** A contractor who ordered on WhatsApp and has no account yet. */
export async function createContractor(req, res) {
  const { name, phone, email, company } = req.body;
  if (await User.exists({ email })) throw badRequest('الإيميل ده متسجل قبل كده. دوّر عليه بالتليفون أو الإيميل.', { fields: { email: 'الإيميل ده متسجل قبل كده.' } });
  const user = await User.create({
    role: 'contractor',
    name,
    phone,
    email,
    company: company || '',
    // Added by the Wasla team after talking to them, so no review queue.
    status: 'approved',
    statusChangedAt: new Date(),
    passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString('base64url'), BCRYPT_ROUNDS)
  });
  const link = await createResetLink(user._id, 'admin', ADMIN_LINK_TTL_MS);
  res.status(201).json({ contractor: contractorOut(user), setPasswordUrl: link.url, expiresAt: link.expiresAt });
}

// ── Orders ─────────────────────────────────────────────────────────────────

/**
 * Places the orders for a contractor: one order per supplier, as in the cart.
 * body: { contractorId, items[{offerId, quantity}], deliveryLocation, deliveryAddress?, note?, draftCode? }
 */
export async function createWhatsappOrders(req, res) {
  const { contractorId, items, deliveryLocation, deliveryAddress, note, draftCode } = req.body;
  const contractor = await User.findOne({ _id: contractorId, role: 'contractor' });
  if (!contractor) throw notFound('المقاول مش موجود.');
  if (contractor.status !== 'approved') throw conflict('حساب المقاول ده مش مفعّل. فعّله الأول من الحسابات.');

  const offers = await Offer.find({ _id: { $in: items.map((i) => i.offerId) } }).select('supplier warehouse').lean();
  // One order per supplier warehouse.
  const supplierOf = new Map(offers.map((o) => [o._id.toString(), `${o.supplier}:${o.warehouse || 'main'}`]));
  const groups = new Map();
  items.forEach((item) => {
    const supplier = supplierOf.get(item.offerId);
    if (!supplier) throw notFound('عرض من اللي اخترتهم مبقاش موجود. اختار غيره.');
    if (!groups.has(supplier)) groups.set(supplier, []);
    groups.get(supplier).push(item);
  });

  const placed = [];
  for (const group of groups.values()) {
    const order = await placeOrder(
      contractor,
      { items: group, deliveryLocation, deliveryAddress, note },
      { via: 'whatsapp', by: req.user._id }
    );
    placed.push(order);
  }

  if (draftCode) {
    await WaDraft.updateOne(
      { code: draftCode },
      { $set: { usedAt: new Date(), usedBy: req.user._id, contractor: contractor._id }, $push: { orders: { $each: placed.map((o) => o._id) } } }
    );
  }

  res.status(201).json({ orders: placed.map((o) => serializeOrder(o, req.user)) });
}

/** Recent WhatsApp orders: staff see their own, admins see all. */
export async function listWhatsappOrders(req, res) {
  const filter = { createdVia: 'whatsapp' };
  if (req.user.role === 'staff') filter.createdBy = req.user._id;
  const orders = await Order.find(filter)
    .populate([
      { path: 'contractor', select: 'name company phone email address' },
      { path: 'supplier', select: 'name company phone email address paymentNumber accountNumber' }
    ])
    .sort({ createdAt: -1 })
    .limit(50);
  res.json({ orders: orders.map((o) => serializeOrder(o, req.user)) });
}

// ── Staff accounts (admins only) ───────────────────────────────────────────

export async function createStaff(req, res) {
  const { name, phone, email } = req.body;
  if (await User.exists({ email })) throw badRequest('الإيميل ده متسجل قبل كده.', { fields: { email: 'الإيميل ده متسجل قبل كده.' } });
  const user = await User.create({
    role: 'staff',
    name,
    phone,
    email,
    status: 'approved',
    statusChangedAt: new Date(),
    passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString('base64url'), BCRYPT_ROUNDS)
  });
  const link = await createResetLink(user._id, 'admin', ADMIN_LINK_TTL_MS);
  res.status(201).json({ user: user.toPublicJSON(), setPasswordUrl: link.url, expiresAt: link.expiresAt });
}

/** Admin adds a supplier met by phone or in person: active at once, password by link. */
export async function createSupplier(req, res) {
  const { name, company, phone, email, address } = req.body;
  if (await User.exists({ email })) throw badRequest('الإيميل ده متسجل قبل كده.', { fields: { email: 'الإيميل ده متسجل قبل كده.' } });
  const user = await User.create({
    role: 'supplier',
    name,
    company: company || '',
    phone,
    email,
    address: address || '',
    status: 'approved',
    statusChangedAt: new Date(),
    passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString('base64url'), BCRYPT_ROUNDS)
  });
  const link = await createResetLink(user._id, 'admin', ADMIN_LINK_TTL_MS);
  res.status(201).json({ user: user.toPublicJSON(), setPasswordUrl: link.url, expiresAt: link.expiresAt });
}

export async function listStaff(req, res) {
  const staff = await User.find({ role: 'staff' }).select('name phone email status createdAt').sort({ createdAt: -1 }).lean();
  const counts = await Order.aggregate([
    { $match: { createdVia: 'whatsapp', createdBy: { $in: staff.map((s) => s._id) } } },
    { $group: { _id: '$createdBy', n: { $sum: 1 } } }
  ]);
  const byId = new Map(counts.map((c) => [c._id.toString(), c.n]));
  res.json({
    staff: staff.map((s) => ({ id: s._id.toString(), name: s.name, phone: s.phone, email: s.email, status: s.status, orders: byId.get(s._id.toString()) || 0 }))
  });
}

