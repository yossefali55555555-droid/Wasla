import mongoose from 'mongoose';
import { env, assertDatabaseConfigured } from './env.js';

mongoose.set('strictQuery', true);

// Serverless functions are frozen and thawed between invocations. Keeping the
// connection on globalThis lets a warm instance reuse it instead of opening a
// new pool for every request (which would exhaust Atlas connection limits).
const globalKey = '__waslaMongoCache';
const cache = globalThis[globalKey] || (globalThis[globalKey] = { conn: null, promise: null });

export async function connectDB() {
  if (cache.conn && mongoose.connection.readyState === 1) {
    return cache.conn;
  }

  if (!cache.promise || mongoose.connection.readyState === 0 || mongoose.connection.readyState === 3) {
    assertDatabaseConfigured();
    cache.promise = mongoose
      .connect(env.MONGODB_URI, {
        bufferCommands: false,
        maxPoolSize: env.isVercel ? 5 : 10,
        minPoolSize: 0,
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        autoIndex: true
      })
      .then((instance) => instance)
      .catch((error) => {
        // Reset so the next request retries instead of reusing a rejected promise.
        cache.promise = null;
        cache.conn = null;
        throw error;
      });
  }

  cache.conn = await cache.promise;
  return cache.conn;
}

// Used by connect-mongo so sessions share the same cached MongoClient.
export function getMongoClientPromise() {
  return connectDB().then((instance) => instance.connection.getClient());
}

export async function disconnectDB() {
  await mongoose.disconnect();
  cache.conn = null;
  cache.promise = null;
}

mongoose.connection.on('disconnected', () => {
  cache.conn = null;
});

mongoose.connection.on('error', (error) => {
  console.error('[db] MongoDB connection error:', error.message);
});
