#!/usr/bin/env node
// Seeds the Wasla database: indexes, categories, master catalog and the admin.
// Safe and repeatable — running it twice never creates duplicates.
//
//   npm run seed                         (from repo root)
//   npm run seed:reset-admin --prefix backend  (also resets the admin password from .env)
import { env } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { seedCatalog, ensureAdmin, syncAllIndexes } from '../src/services/bootstrapService.js';

const resetPassword = process.argv.includes('--reset-admin-password');

async function main() {
  if (!env.MONGODB_URI) {
    console.error('✖ MONGODB_URI is not set. Copy .env.example to .env and fill it in.');
    process.exit(1);
  }

  console.log('→ Connecting to MongoDB…');
  await connectDB();

  console.log('→ Building indexes…');
  await syncAllIndexes();

  console.log('→ Seeding categories and master catalog…');
  const catalog = await seedCatalog();
  console.log(`  ✓ ${catalog.createdCategories} new categories, ${catalog.createdItems} new items`);

  console.log('→ Ensuring admin account…');
  const admin = await ensureAdmin({ resetPassword });
  if (admin.status === 'skipped') {
    console.warn(`  ! Admin skipped: ${admin.reason}`);
  } else {
    console.log(`  ✓ Admin ${admin.status}: ${admin.email}`);
  }

  console.log('✔ Seed finished.');
}

main()
  .catch((error) => {
    console.error('✖ Seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDB().catch(() => {});
  });
