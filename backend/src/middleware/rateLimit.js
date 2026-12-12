import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { RateLimit } from '../models/index.js';

/**
 * express-rate-limit store backed by MongoDB. Serverless instances share no
 * memory, so an in-memory counter would reset on every cold start and could be
 * bypassed by hitting different instances.
 */
export class MongoRateLimitStore {
  constructor(prefix) {
    this.prefix = prefix;
    this.localKeys = false;
    this.windowMs = 60 * 1000;
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  keyFor(key) {
    return `${this.prefix}:${key}`;
  }

  async increment(key) {
    const now = new Date();
    const freshReset = new Date(now.getTime() + this.windowMs);
    // Single atomic pipeline update: start a new window if the old one expired,
    // otherwise increment the existing counter.
    const doc = await RateLimit.findOneAndUpdate(
      { _id: this.keyFor(key) },
      [
        {
          $set: {
            hits: {
              $cond: [{ $gt: [{ $ifNull: ['$resetAt', now] }, now] }, { $add: ['$hits', 1] }, 1]
            },
            resetAt: {
              $cond: [{ $gt: [{ $ifNull: ['$resetAt', now] }, now] }, '$resetAt', freshReset]
            }
          }
        }
      ],
      { upsert: true, new: true, lean: true }
    );
    return { totalHits: doc.hits, resetTime: doc.resetAt };
  }

  async decrement(key) {
    await RateLimit.updateOne({ _id: this.keyFor(key), hits: { $gt: 0 } }, { $inc: { hits: -1 } });
  }

  async resetKey(key) {
    await RateLimit.deleteOne({ _id: this.keyFor(key) });
  }
}

function buildLimiter({ name, windowMs, max, message }) {
  return rateLimit({
    windowMs,
    limit: Math.max(1, Math.round(max * env.RATE_LIMIT_MULTIPLIER)),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: new MongoRateLimitStore(name),
    // If MongoDB is briefly unavailable, do not lock everyone out.
    passOnStoreError: true,
    handler: (req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message } });
    }
  });
}

// PAUSED at the owner's request (10 Dec 2026) while he tests: no limit on
// sign-in attempts. To turn it back on, set LOGIN_LIMIT_PAUSED to false.
const LOGIN_LIMIT_PAUSED = true;
const loginLimiterActive = buildLimiter({
  name: 'login',
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'محاولات دخول كتير، استنى ربع ساعة وجرّب تاني.'
});
export const loginLimiter = LOGIN_LIMIT_PAUSED ? (req, res, next) => next() : loginLimiterActive;

export const forgotLimiter = buildLimiter({
  name: 'forgot',
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'طلبات كتير لتغيير كلمة السر، استنى ربع ساعة وجرّب تاني.'
});

export const registerLimiter = buildLimiter({
  name: 'register',
  windowMs: 60 * 60 * 1000,
  max: 8,
  message: 'عملت تسجيلات كتير من نفس الجهاز، جرّب بعد ساعة.'
});

export const sensitiveLimiter = buildLimiter({
  name: 'sensitive',
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: 'طلبات كتير في وقت قصير، خد نفسك وجرّب بعد شوية.'
});

export const assistantLimiter = buildLimiter({
  name: 'assistant',
  windowMs: 60 * 1000,
  max: 30,
  message: 'بعت رسايل كتير ورا بعض، استنى دقيقة وكمّل.'
});

// Admin catalog photos: a whole catalog can be photographed in one sitting.
export const catalogImageLimiter = buildLimiter({
  name: 'catalog-image',
  windowMs: 15 * 60 * 1000,
  max: 400,
  message: 'رفعت صور كتير في وقت قصير، جرّب بعد شوية.'
});

export const uploadLimiter = buildLimiter({
  name: 'upload',
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'رفعت صور كتير في وقت قصير، جرّب بعد شوية.'
});

export const publicLimiter = buildLimiter({
  name: 'public',
  windowMs: 60 * 1000,
  max: 60,
  message: 'طلبات كتير، جرّب بعد دقيقة.'
});
