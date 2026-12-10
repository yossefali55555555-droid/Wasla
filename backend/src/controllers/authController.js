import bcrypt from 'bcrypt';
import { User } from '../models/index.js';
import { BCRYPT_ROUNDS } from '../services/bootstrapService.js';
import { notifyAdmins, notifyUser } from '../services/notificationService.js';
import { issueCsrfToken, rotateCsrfToken } from '../middleware/csrf.js';
import { AppError, badRequest, notFound } from '../utils/AppError.js';
import { toPoint } from '../utils/geo.js';
import { SESSION_COOKIE_NAME } from '../config/session.js';
import { env } from '../config/env.js';

// Comparing against a real hash when the email does not exist keeps response
// times equal, so attackers cannot probe which emails are registered.
let dummyHashPromise = null;
function getDummyHash() {
  if (!dummyHashPromise) dummyHashPromise = bcrypt.hash('wasla-timing-equaliser-password', BCRYPT_ROUNDS);
  return dummyHashPromise;
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
}

async function startSession(req, user) {
  // New session id on login/registration prevents session fixation.
  await regenerateSession(req);
  req.session.userId = user._id.toString();
  req.session.role = user.role;
  req.session.sv = user.sessionVersion || 0;
  const csrfToken = rotateCsrfToken(req);
  await saveSession(req);
  return csrfToken;
}

export async function getCsrfToken(req, res) {
  const csrfToken = issueCsrfToken(req);
  res.set('Cache-Control', 'no-store');
  res.json({ csrfToken });
}

export async function me(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json({ user: req.user ? req.user.toPublicJSON() : null });
}

export async function register(req, res) {
  const data = req.body;

  const existing = await User.exists({ email: data.email });
  if (existing) {
    throw new AppError(409, 'الإيميل ده متسجل قبل كده، جرّب تسجل دخول.', 'EMAIL_TAKEN');
  }

  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
  const doc = {
    role: data.role,
    name: data.name,
    company: data.company,
    phone: data.phone,
    email: data.email,
    passwordHash,
    status: 'pending',
    address: data.address
  };
  if (data.location) doc.location = toPoint(data.location);
  if (data.role === 'supplier') {
    doc.paymentNumber = data.paymentNumber;
    doc.accountNumber = data.accountNumber;
  }
  if (data.role === 'driver') {
    doc.vehicle = { type: data.vehicleType, plate: data.plate || '', capacityTons: data.capacityTons };
  }

  // Signed up from someone's invite link: remember who brought them.
  let inviter = null;
  if (data.ref && /^[A-Z0-9]{4,12}$/.test(data.ref)) {
    inviter = await User.findOne({ inviteCode: data.ref }).select('_id name').lean();
    if (inviter) doc.invitedBy = inviter._id;
  }

  let user;
  try {
    user = await User.create(doc);
  } catch (error) {
    if (error && error.code === 11000) {
      throw new AppError(409, 'الإيميل ده متسجل قبل كده، جرّب تسجل دخول.', 'EMAIL_TAKEN');
    }
    throw error;
  }

  const roleLabel = { supplier: 'مورد', driver: 'سواق' }[user.role] || 'مقاول';
  await notifyAdmins(
    `حساب ${roleLabel} جديد مستني المراجعة: ${user.name}${user.company ? ` (${user.company})` : ''}${inviter ? `، جه عن طريق دعوة ${inviter.name}` : ''}`,
    '/admin/accounts'
  );
  if (inviter) {
    await notifyUser(inviter._id, `🎉 ${user.company || user.name} سجّل في وصلة من لينك دعوتك. شكرًا إنك بتنشر وصلة!`, '/profile#invite').catch(() => null);
  }

  const csrfToken = await startSession(req, user);
  res.status(201).json({ user: user.toPublicJSON(), csrfToken });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  const valid = await bcrypt.compare(password, user ? user.passwordHash : await getDummyHash());
  if (!user || !valid) {
    throw new AppError(401, 'الإيميل أو كلمة السر غلط.', 'INVALID_CREDENTIALS');
  }

  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });

  const csrfToken = await startSession(req, user);
  res.json({ user: user.toPublicJSON(), csrfToken });
}

export async function logout(req, res) {
  await new Promise((resolve) => {
    req.session.destroy((error) => {
      if (error) console.error('[auth] session destroy failed:', error.message);
      resolve();
    });
  });
  res.clearCookie(SESSION_COOKIE_NAME, {
    path: '/',
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'lax'
  });
  res.json({ ok: true });
}

export async function updateProfile(req, res) {
  const data = req.body;
  const user = req.user;

  user.name = data.name;
  user.company = data.company;
  user.phone = data.phone;
  user.address = data.address;

  if (user.role === 'supplier') {
    if (!data.location && !user.location) {
      throw badRequest('المورد لازم يحدد مكان نشاطه على الخريطة.', { fields: { location: 'حدد الموقع على الخريطة.' } });
    }
    if (!data.paymentNumber || data.paymentNumber.length < 6) {
      throw badRequest('رقم الدفع مطلوب للمورد.', { fields: { paymentNumber: 'رقم الدفع مطلوب.' } });
    }
    user.paymentNumber = data.paymentNumber;
    user.accountNumber = data.accountNumber;
    if (data.delivery) user.delivery = { set: true, fee: data.delivery.fee, perKm: data.delivery.perKm || 0, days: data.delivery.days };
  }
  if (user.role === 'driver') {
    if (data.vehicleType) user.set('vehicle.type', data.vehicleType);
    if (data.plate !== undefined) user.set('vehicle.plate', data.plate || '');
    if (data.capacityTons !== undefined) user.set('vehicle.capacityTons', data.capacityTons ?? undefined);
  }
  if (data.location) user.location = toPoint(data.location);
  if (typeof data.emailNotifications === 'boolean') user.emailNotifications = data.emailNotifications;

  await user.save();
  res.json({ user: user.toPublicJSON() });
}

/** Contractor saved sites: add, edit, remove. Each returns the updated user. */
export async function addSite(req, res) {
  const user = await User.findById(req.user._id);
  if ((user.sites || []).length >= 20) throw badRequest('أقصى عدد مواقع ٢٠. امسح موقع قديم الأول.');
  user.sites.push({ name: req.body.name, address: req.body.address || '', location: toPoint(req.body.location) });
  await user.save();
  res.status(201).json({ user: user.toPublicJSON() });
}

export async function updateSite(req, res) {
  const user = await User.findById(req.user._id);
  const site = user.sites.id(req.params.siteId);
  if (!site) throw notFound('الموقع مش موجود.');
  site.name = req.body.name;
  site.address = req.body.address || '';
  site.location = toPoint(req.body.location);
  await user.save();
  res.json({ user: user.toPublicJSON() });
}

export async function deleteSite(req, res) {
  const user = await User.findById(req.user._id);
  const site = user.sites.id(req.params.siteId);
  if (!site) throw notFound('الموقع مش موجود.');
  site.deleteOne();
  await user.save();
  res.json({ user: user.toPublicJSON() });
}


/** My invite link and how many people signed up with it. */
export async function myInvite(req, res) {
  const user = await User.findById(req.user._id);
  const code = await user.ensureInviteCode();
  const [invited, approved] = await Promise.all([
    User.countDocuments({ invitedBy: user._id }),
    User.countDocuments({ invitedBy: user._id, status: 'approved' })
  ]);
  res.json({ code, invited, approved });
}
