import { ensureBootstrapped } from '../services/bootstrapService.js';
import { AppError } from '../utils/AppError.js';

// Every API request waits for the cached MongoDB connection (and the one-time
// bootstrap) before reaching sessions or routes. On a warm instance this is a
// resolved promise and costs nothing.
export async function ensureDb(req, res, next) {
  try {
    await ensureBootstrapped();
    next();
  } catch (error) {
    console.error('[db] unable to connect:', error.message);
    next(new AppError(503, 'الخدمة مش متاحة دلوقتي، جرّب كمان شوية.', 'DB_UNAVAILABLE'));
  }
}
