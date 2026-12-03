// Shared test setup: an in-memory MongoDB replica set (supports transactions,
// like Atlas) and the Express app loaded AFTER the env is configured.
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import sharp from 'sharp';
import request from 'supertest';

export const ADMIN_EMAIL = 'admin@wasla.test';
export const ADMIN_PASSWORD = 'AdminPass123';

let replSet = null;

export async function startTestEnvironment() {
  if (process.env.MONGODB_URI_TEST) {
    process.env.MONGODB_URI = process.env.MONGODB_URI_TEST;
  } else {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    process.env.MONGODB_URI = replSet.getUri('wasla_test');
  }
  process.env.NODE_ENV = 'test';
  process.env.SESSION_SECRET = 'test-session-secret-that-is-long-enough-1234567890';
  process.env.ADMIN_EMAIL = ADMIN_EMAIL;
  process.env.ADMIN_PASSWORD = ADMIN_PASSWORD;
  process.env.RATE_LIMIT_MULTIPLIER = '100';

  const { default: app } = await import('../src/app.js');
  const db = await import('../src/config/db.js');
  const models = await import('../src/models/index.js');
  const bootstrap = await import('../src/services/bootstrapService.js');
  await db.connectDB();
  await bootstrap.ensureBootstrapped();
  return { app, db, models, bootstrap };
}

export async function stopTestEnvironment(db) {
  if (db) await db.disconnectDB();
  if (replSet) await replSet.stop();
}

/** A supertest agent that keeps cookies and the CSRF token, like a browser tab. */
export async function createClient(app) {
  const agent = request.agent(app);
  const res = await agent.get('/api/auth/csrf');
  const client = {
    agent,
    csrf: res.body.csrfToken,
    async get(path) {
      return agent.get(path);
    },
    async send(method, path, body) {
      const res2 = await agent[method](path).set('X-CSRF-Token', client.csrf).send(body);
      if (res2.body && res2.body.csrfToken) client.csrf = res2.body.csrfToken;
      return res2;
    },
    post(path, body) {
      return client.send('post', path, body);
    },
    put(path, body) {
      return client.send('put', path, body);
    },
    patch(path, body) {
      return client.send('patch', path, body);
    },
    del(path) {
      return client.send('delete', path);
    }
  };
  return client;
}

export async function signatureImage() {
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="240"><path d="M20 180 C 120 20, 220 220, 320 90 S 520 200, 580 50" stroke="#0b1f33" stroke-width="5" fill="none"/></svg>'
  );
  return sharp(svg).png().toBuffer();
}

export async function blankSignature() {
  return sharp({ create: { width: 600, height: 240, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .png()
    .toBuffer();
}

export async function photoImage() {
  return sharp({ create: { width: 2400, height: 1800, channels: 3, background: '#7a9a3a' } })
    .jpeg({ quality: 90 })
    .toBuffer();
}
