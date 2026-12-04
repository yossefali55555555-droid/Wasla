import { User } from '../models/index.js';
import { AppError, unauthorized, forbidden } from '../utils/AppError.js';

/**
 * Loads the logged-in user from the session on every request (status and role
 * are re-read from MongoDB, so an admin approval/rejection takes effect immediately).
 */
export async function loadUser(req, res, next) {
  try {
    req.user = null;
    const userId = req.session?.userId;
    if (!userId) return next();
    const user = await User.findById(userId);
    // A password reset signs out every session started before it.
    if (!user || (user.sessionVersion || 0) !== (req.session.sv || 0)) {
      delete req.session.userId;
      delete req.session.sv;
      return next();
    }
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(req, res, next) {
  if (!req.user) return next(unauthorized());
  next();
}

/** Pending or rejected accounts cannot use the application. */
export function requireApproved(req, res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.status === 'pending') {
    return next(new AppError(403, 'حسابك لسه تحت المراجعة، هنبلغك أول ما يتم تفعيله.', 'ACCOUNT_PENDING'));
  }
  if (req.user.status === 'rejected') {
    return next(new AppError(403, 'للأسف طلب التسجيل بتاعك اترفض.', 'ACCOUNT_REJECTED'));
  }
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}
