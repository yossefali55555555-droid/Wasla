// Local development server. Vercel never runs this file — it imports the app
// from backend/api/index.js and runs it as a Serverless Function instead.
import app from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { ensureBootstrapped } from './services/bootstrapService.js';

async function start() {
  try {
    await connectDB();
    await ensureBootstrapped();
    console.log('[server] MongoDB connected');
  } catch (error) {
    console.error('[server] MongoDB connection failed:', error.message);
    console.error('[server] The API will keep retrying on each request. Check MONGODB_URI in .env.');
  }

  const server = app.listen(env.PORT, () => {
    console.log(`[server] Wasla API listening on http://localhost:${env.PORT}/api (NODE_ENV=${env.NODE_ENV})`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] ${signal} received, shutting down…`);
    server.close(async () => {
      await disconnectDB().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
