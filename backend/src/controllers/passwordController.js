import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { PasswordReset, User } from '../models/index.js';
import { BCRYPT_ROUNDS } from '../services/bootstrapService.js';
import { emailEnabled, renderEmail, sendEmail } from '../services/mailService.js';
import { env } from '../config/env.js';
import { AppError, notFound } from '../utils/AppError.js';

const EMAIL_LINK_TTL_MS = 60 * 60 * 1000; // 1 hour
export const ADMIN_LINK_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (sent by hand, e.g. WhatsApp)

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export async function createResetLink(userId, createdBy, ttlMs) {
  const token = crypto.randomBytes(32).toString('base64url'); // 43 chars
  await PasswordReset.create({ user: userId, tokenHash: hashToken(token), createdBy, expiresAt: new Date(Date.now() + ttlMs) });
  return { token, url: `${env.APP_URL}/reset-password?token=${token}`, expiresAt: new Date(Date.now() + ttlMs) };
}

/**
 * Step 1: the user asks for a reset link by email. The answer is the same
 * whether or not the email exists, so accounts cannot be discovered here.
 */
export async function forgotPassword(req, res) {
  const enabled = emailEnabled();
  if (enabled) {
    const user = await User.findOne({ email: req.body.email, status: { $ne: 'rejected' } }).select('email name');
    if (user) {
      const recent = await PasswordReset.countDocuments({ user: user._id, createdAt: { $gt: new Date(Date.now() - 15 * 60 * 1000) } });
      if (recent < 3) {
        const { url } = await createResetLink(user._id, 'email', EMAIL_LINK_TTL_MS);
        await sendEmail({
          to: user.email,
          name: user.name,
          subject: 'وصلة: تغيير كلمة السر',
          text: `لو انت اللي طلبت تغيير كلمة السر، افتح اللينك ده خلال ساعة: ${url}`,
          html: renderEmail({
            kicker: 'أمان الحساب',
            heading: 'تغيير كلمة السر',
            name: user.name,
            message: 'وصلنا طلب لتغيير كلمة السر بتاعة حسابك في وصلة. دوس على الزرار واختار كلمة سر جديدة.',
            preheader: 'لينك تغيير كلمة السر، شغال لمدة ساعة.',
            details: [
              ['الحساب', user.email],
              ['اللينك شغال لحد', new Date(Date.now() + EMAIL_LINK_TTL_MS).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'long' })]
            ],
            note: 'اللينك بيشتغل مرة واحدة بس. ولما تغيّر كلمة السر، هنخرّجك من كل الأجهزة التانية.',
            buttonLabel: 'غيّر كلمة السر',
            buttonUrl: url,
            footer: 'لو مش انت اللي طلبت، تجاهل الرسالة دي وكلمة السر هتفضل زي ما هي. محدش من وصلة هيطلب منك كلمة السر أبدًا.'
          })
        });
      }
    }
  }
  res.json({ ok: true, emailEnabled: enabled });
}

/** Step 2: the link's token sets a new password and signs out every old session. */
export async function resetPassword(req, res) {
  const { token, password } = req.body;
  const now = new Date();
  // Claim the token atomically so it can only ever be used once.
  const reset = await PasswordReset.findOneAndUpdate(
    { tokenHash: hashToken(token), usedAt: { $exists: false }, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { new: true }
  );
  if (!reset) {
    throw new AppError(400, 'اللينك ده انتهى أو اتستخدم قبل كده. اطلب لينك جديد.', 'RESET_LINK_INVALID');
  }
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await User.findByIdAndUpdate(reset.user, { $set: { passwordHash }, $inc: { sessionVersion: 1 } }, { new: true });
  if (!user) throw notFound('الحساب مش موجود.');
  await PasswordReset.deleteMany({ user: user._id, _id: { $ne: reset._id } });
  res.json({ ok: true });
}

/** Admin: a one-time link to send to the user by hand (works without email). */
export async function adminResetLink(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('الحساب مش موجود.');
  const user = await User.findById(req.params.id).select('role');
  if (!user) throw notFound('الحساب مش موجود.');
  if (user.role === 'admin' && user._id.toString() !== req.user._id.toString()) {
    throw new AppError(403, 'مينفعش تطلّع لينك لحساب أدمن تاني.', 'FORBIDDEN');
  }
  const { url, expiresAt } = await createResetLink(user._id, 'admin', ADMIN_LINK_TTL_MS);
  res.set('Cache-Control', 'no-store');
  res.json({ url, expiresAt });
}
