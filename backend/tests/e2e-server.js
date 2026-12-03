// Lives in backend/tests so it resolves backend/node_modules.
// Starts Wasla for Playwright exactly like production: ONE origin serving the
// built React app (frontend/dist) and the Express API under /api, backed by an
// in-memory MongoDB replica set (or E2E_MONGODB_URI if provided).
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { E2E_PORT, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } from '../../e2e/constants.js';

async function main() {
  let replSet = null;
  if (process.env.E2E_MONGODB_URI) {
    process.env.MONGODB_URI = process.env.E2E_MONGODB_URI;
  } else {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    process.env.MONGODB_URI = replSet.getUri('wasla_e2e');
  }
  process.env.NODE_ENV = 'test';
  process.env.SESSION_SECRET = 'e2e-session-secret-that-is-long-enough-0987654321';
  process.env.ADMIN_EMAIL = E2E_ADMIN_EMAIL;
  process.env.ADMIN_PASSWORD = E2E_ADMIN_PASSWORD;
  process.env.SERVE_FRONTEND = '1';
  process.env.RATE_LIMIT_MULTIPLIER = '100';

  const { default: app } = await import('../src/app.js');
  const { connectDB } = await import('../src/config/db.js');
  const { ensureBootstrapped } = await import('../src/services/bootstrapService.js');
  await connectDB();
  await ensureBootstrapped();

  const server = app.listen(E2E_PORT, () => {
    console.log(`[e2e] Wasla running on http://localhost:${E2E_PORT}`);
  });

  const stop = async () => {
    server.close();
    if (replSet) await replSet.stop();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((error) => {
  console.error('[e2e] failed to start', error);
  process.exit(1);
});
