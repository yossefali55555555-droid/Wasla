import session from 'express-session';
import MongoStoreModule from 'connect-mongo';
import { env } from './env.js';
import { getMongoClientPromise } from './db.js';

const MongoStore = typeof MongoStoreModule.create === 'function' ? MongoStoreModule : MongoStoreModule.default;

export const SESSION_COOKIE_NAME = 'wasla.sid';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

// Sessions live in MongoDB Atlas, never in process memory, so a login made on
// one serverless instance is valid on every other instance.
export function createSessionMiddleware() {
  const store = MongoStore.create({
    clientPromise: getMongoClientPromise(),
    collectionName: 'sessions',
    ttl: SEVEN_DAYS_MS / 1000,
    autoRemove: 'native',
    touchAfter: 24 * 60 * 60,
    stringify: false
  });

  store.on('error', (error) => {
    console.error('[session] store error:', error.message);
  });

  return session({
    name: SESSION_COOKIE_NAME,
    secret: env.SESSION_SECRET,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: false,
    proxy: true,
    unset: 'destroy',
    cookie: {
      httpOnly: true,
      secure: env.isProd,
      // Frontend and API share one domain, so "lax" is safe and blocks
      // cross-site POSTs carrying the cookie (in addition to the CSRF token).
      sameSite: 'lax',
      maxAge: SEVEN_DAYS_MS,
      path: '/'
    }
  });
}
