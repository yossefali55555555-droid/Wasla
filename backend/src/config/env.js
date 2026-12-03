import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const backendRoot = path.resolve(here, '../..');

// Local development: load the shared root .env first, then an optional backend/.env.
// On Vercel the variables come from Project Settings and these files do not exist.
for (const file of [path.join(repoRoot, '.env'), path.join(backendRoot, '.env')]) {
  if (fs.existsSync(file)) {
    dotenv.config({ path: file, override: false, encoding: 'utf8' });
  }
}

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProd = NODE_ENV === 'production';
const isTest = NODE_ENV === 'test';

function read(name, fallback = '') {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : value;
}

let sessionSecret = read('SESSION_SECRET');
if (!sessionSecret) {
  if (isProd) {
    // Fail loudly in production: an unsigned/guessable session secret is a security hole.
    throw new Error('SESSION_SECRET environment variable is required in production.');
  }
  sessionSecret = 'wasla-local-development-secret-change-me-0123456789';
}
if (isProd && sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET must be at least 32 characters long in production.');
}

export const env = Object.freeze({
  NODE_ENV,
  isProd,
  isTest,
  isVercel: Boolean(process.env.VERCEL),
  PORT: Number(read('PORT', '3000')),
  MONGODB_URI: read('MONGODB_URI'),
  SESSION_SECRET: sessionSecret,
  ADMIN_EMAIL: read('ADMIN_EMAIL').trim().toLowerCase(),
  ADMIN_PASSWORD: read('ADMIN_PASSWORD'),
  ADMIN_NAME: read('ADMIN_NAME', 'مدير وصلة'),
  ADMIN_PHONE: read('ADMIN_PHONE', '01000000000'),
  CORS_ORIGINS: read('CORS_ORIGINS')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  SERVE_FRONTEND: read('SERVE_FRONTEND') === '1',
  // Rate limits are multiplied in tests so automated suites are not throttled.
  RATE_LIMIT_MULTIPLIER: Number(read('RATE_LIMIT_MULTIPLIER', isTest ? '100' : '1')),
  repoRoot
});

export function assertDatabaseConfigured() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI environment variable is not set.');
  }
}
