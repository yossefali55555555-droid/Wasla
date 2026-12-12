import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { env } from './config/env.js';
import { createSessionMiddleware } from './config/session.js';
import { ensureDb } from './middleware/ensureDb.js';
import { loadUser } from './middleware/auth.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import apiRoutes from './routes/index.js';

/**
 * Builds the Express application. It never calls app.listen(): this module's
 * default export is the Vercel "backend" service entrypoint (see vercel.json),
 * and server.js starts the same app locally. Vercel forwards the original
 * path, so every route stays mounted under /api.
 */
export function createApp() {
  const app = express();

  // Vercel (and most hosts) terminate TLS at a proxy. Trusting the first hop
  // lets Express see HTTPS, so secure cookies are sent, and gives real client IPs.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.set('json spaces', 0);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://unpkg.com', "'sha256-x7gFX3I/+bGCOwhtipLy5MoailrGOKYfz8bhSPMPXk8='"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://unpkg.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'https://*.tile.openstreetmap.org', 'https://tile.openstreetmap.org', 'https://unpkg.com'],
          connectSrc: ["'self'", 'https://nominatim.openstreetmap.org'],
          workerSrc: ["'self'", 'blob:'],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: env.isProd ? [] : null
        }
      },
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: env.isProd ? { maxAge: 63072000, includeSubDomains: true } : false
    })
  );

  // Same-origin by default. Extra origins only if explicitly configured.
  app.use(
    '/api',
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (env.CORS_ORIGINS.includes(origin)) return callback(null, true);
        // Same-origin requests also send Origin on POST; let csrfProtection judge the host.
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token']
    })
  );

  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use(express.json({ limit: '100kb', type: ['application/json', 'application/*+json'] }));
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));

  // Order matters: DB → session (stored in MongoDB) → user → CSRF → routes.
  let sessionMiddleware = null;
  app.use('/api', ensureDb, (req, res, next) => {
    if (!sessionMiddleware) sessionMiddleware = createSessionMiddleware();
    sessionMiddleware(req, res, next);
  });
  app.use('/api', loadUser);
  app.use('/api', csrfProtection);
  app.use('/api', apiRoutes);
  app.use('/api', notFoundHandler);

  // Local/E2E only: serve the built React app from the same origin (Vercel
  // serves frontend/dist as static files instead, see vercel.json).
  if (env.SERVE_FRONTEND) {
    const dist = path.join(env.repoRoot, 'frontend', 'dist');
    if (fs.existsSync(dist)) {
      app.use(express.static(dist, { index: false, maxAge: '1h' }));
      app.get(/^(?!\/api\/).*/, (req, res) => {
        res.set('Content-Type', 'text/html; charset=utf-8');
        res.sendFile(path.join(dist, 'index.html'));
      });
    } else {
      console.warn('[app] SERVE_FRONTEND=1 but frontend/dist was not found. Run `npm run build` first.');
    }
  }

  app.use(errorHandler);
  return app;
}

const app = createApp();
export default app;
