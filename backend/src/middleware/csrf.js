import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
export const CSRF_HEADER = 'x-csrf-token';

/**
 * Synchronizer-token pattern: a random token is stored in the MongoDB-backed
 * session and returned to the SPA via GET /api/auth/csrf. Every state-changing
 * request must echo it in the X-CSRF-Token header. Because the token lives in
 * the session store (not memory) it works across serverless instances.
 */
export function issueCsrfToken(req) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  return req.session.csrfToken;
}

export function rotateCsrfToken(req) {
  req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  return req.session.csrfToken;
}

function tokensMatch(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function originAllowed(req) {
  const origin = req.get('origin');
  if (!origin) {
    // Same-origin fetches from some browsers omit Origin; fall back to Referer.
    const referer = req.get('referer');
    if (!referer) return true;
    try {
      return new URL(referer).host === req.get('host');
    } catch {
      return false;
    }
  }
  try {
    const parsed = new URL(origin);
    if (parsed.host === req.get('host')) return true;
    return env.CORS_ORIGINS.includes(parsed.origin);
  } catch {
    return false;
  }
}

export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  if (!originAllowed(req)) {
    return next(new AppError(403, 'الطلب جاي من مصدر مش موثوق.', 'CSRF_ORIGIN'));
  }

  const provided = req.get(CSRF_HEADER);
  const expected = req.session?.csrfToken;
  if (!tokensMatch(provided, expected)) {
    return next(new AppError(403, 'انتهت صلاحية الجلسة، حدّث الصفحة وجرّب تاني.', 'CSRF_INVALID'));
  }
  next();
}
