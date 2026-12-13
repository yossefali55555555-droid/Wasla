// End-to-end API test of the whole Wasla business workflow (Supertest).
// Runs against an in-memory MongoDB replica set, or MONGODB_URI_TEST if set.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import {
  startTestEnvironment,
  stopTestEnvironment,
  createClient,
  signatureImage,
  blankSignature,
  photoImage,
  ADMIN_EMAIL,
  ADMIN_PASSWORD
} from './helpers.js';

let app;
let db;
let models;
const ctx = {};

before(async () => {
  ({ app, db, models } = await startTestEnvironment());
});

after(async () => {
  await stopTestEnvironment(db);
});

const unique = Date.now().toString(36);
const contractorData = {
  role: 'contractor',
  name: 'أحمد المقاول',
  company: 'شركة البناء الحديث',
  phone: '01011111111',
  email: `contractor-${unique}@wasla.test`,
  password: 'Contractor123',
  address: 'مدينة نصر'
};
const supplierData = {
  role: 'supplier',
  name: 'محمود المورد',
  company: 'مخازن النيل',
  phone: '01022222222',
  email: `supplier-${unique}@wasla.test`,
  password: 'Supplier123',
  address: 'شبرا',
  location: { lat: 30.07, lng: 31.245 },
  paymentNumber: '01022222222',
  accountNumber: 'EG12-3456-7890'
};
const supplier2Data = {
  ...supplierData,
  name: 'سعيد المورد',
  company: 'الهرم للتوريدات',
  email: `supplier2-${unique}@wasla.test`,
  phone: '01033333333',
  location: { lat: 29.99, lng: 31.15 },
  paymentNumber: '01033333333'
};

/** The driver loaded the order and set off (receipt is allowed only after this). */
function markPickedUp(orderId) {
  return mongoose.connection
    .collection('orders')
    .updateOne({ _id: new mongoose.Types.ObjectId(String(orderId)) }, { $set: { 'dispatch.state': 'picked_up', 'dispatch.pickedUpAt': new Date() } });
}

test('health endpoint responds', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test('state-changing requests without a CSRF token are rejected', async () => {
  const res = await request(app).post('/api/auth/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'CSRF_INVALID');
});

test('requests from a foreign Origin are rejected', async () => {
  const client = await createClient(app);
  const res = await client.agent
    .post('/api/auth/login')
    .set('Origin', 'https://evil.example')
    .set('X-CSRF-Token', client.csrf)
    .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  assert.equal(res.status, 403);
});

test('supplier registration requires a map location and payment number', async () => {
  const client = await createClient(app);
  const { location, paymentNumber, ...withoutLocation } = supplierData;
  const res = await client.post('/api/auth/register', { ...withoutLocation, email: `x-${unique}@wasla.test` });
  assert.equal(res.status, 400);
  assert.ok(res.body.error.details.fields.location);
  assert.ok(res.body.error.details.fields.paymentNumber);
  assert.ok(location && paymentNumber);
});

test('registration creates pending accounts that cannot use the app', async () => {
  ctx.contractor = await createClient(app);
  ctx.supplier = await createClient(app);
  ctx.supplier2 = await createClient(app);

  let res = await ctx.contractor.post('/api/auth/register', contractorData);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.user.status, 'pending');
  ctx.contractorId = res.body.user.id;

  res = await ctx.supplier.post('/api/auth/register', supplierData);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  ctx.supplierId = res.body.user.id;

  res = await ctx.supplier2.post('/api/auth/register', supplier2Data);
  assert.equal(res.status, 201);
  ctx.supplier2Id = res.body.user.id;

  const user = await models.User.findById(ctx.contractorId).select('+passwordHash');
  assert.ok(user.passwordHash.startsWith('$2'), 'password must be bcrypt-hashed');
  assert.ok(await bcrypt.compare(contractorData.password, user.passwordHash));

  res = await ctx.contractor.get('/api/offers');
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'ACCOUNT_PENDING');

  res = await ctx.contractor.post('/api/auth/register', contractorData);
  assert.equal(res.status, 409);
});

test('admin logs in and approves accounts; a second admin exists for notifications', async () => {
  ctx.admin = await createClient(app);
  let res = await ctx.admin.post('/api/auth/login', { email: ADMIN_EMAIL, password: 'wrong-password1' });
  assert.equal(res.status, 401);
  res = await ctx.admin.post('/api/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.role, 'admin');

  const second = await models.User.create({
    role: 'admin',
    name: 'أدمن تاني',
    phone: '01099999999',
    email: `admin2-${unique}@wasla.test`,
    passwordHash: await bcrypt.hash('Admin2Pass123', 4),
    status: 'approved'
  });
  ctx.admin2Id = second._id.toString();

  res = await ctx.admin.get('/api/admin/users?status=pending');
  assert.equal(res.status, 200);
  const pendingIds = res.body.users.map((u) => u.id);
  for (const id of [ctx.contractorId, ctx.supplierId, ctx.supplier2Id]) {
    assert.ok(pendingIds.includes(id));
    res = await ctx.admin.patch(`/api/admin/users/${id}/status`, { status: 'approved' });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.status, 'approved');
  }

  // Non-admins cannot reach admin endpoints.
  res = await ctx.contractor.get('/api/admin/stats');
  assert.equal(res.status, 403);
});

test('suppliers can only create offers from the master catalog', async () => {
  let res = await ctx.supplier.get('/api/catalog/categories');
  assert.equal(res.status, 200);
  const plumbing = res.body.categories.find((c) => c.name === 'سباكة');
  const electric = res.body.categories.find((c) => c.name === 'كهرباء');
  assert.ok(plumbing && electric, 'seeded categories exist');
  assert.equal(res.body.categories.length >= 6, true);

  res = await ctx.supplier.get(`/api/catalog/items?category=${plumbing.id}`);
  const mixer = res.body.items.find((i) => i.name === 'خلاط مياه حراري');
  assert.equal(mixer.defaultUnit, 'قطعة');
  ctx.plumbing = plumbing;
  ctx.mixer = mixer;

  // Item from another category → rejected
  res = await ctx.supplier.post('/api/offers', {
    categoryId: electric.id,
    masterItemId: mixer.id,
    classType: 'A',
    material: 'نحاس',
    price: 1500,
    unitConfirmed: true,
    stock: 1000
  });
  assert.equal(res.status, 400);

  // Free-text product name is impossible: unknown fields are ignored and an unknown id is rejected
  res = await ctx.supplier.post('/api/offers', {
    categoryId: plumbing.id,
    masterItemId: '65a1b2c3d4e5f60718293a4b',
    itemName: 'منتج من دماغي',
    classType: 'A',
    material: 'نحاس',
    price: 1500,
    unitConfirmed: true,
    stock: 1000
  });
  assert.equal(res.status, 400);

  // Unit must be confirmed
  res = await ctx.supplier.post('/api/offers', {
    categoryId: plumbing.id,
    masterItemId: mixer.id,
    classType: 'A',
    material: 'نحاس',
    price: 1500,
    unitConfirmed: false
  });
  assert.equal(res.status, 400);

  res = await ctx.supplier.post('/api/offers', {
    categoryId: plumbing.id,
    masterItemId: mixer.id,
    classType: 'A',
    material: 'نحاس إيطالي',
    price: 1500,
    unit: 'طن',
    unitConfirmed: true,
    stock: 1000,
    description: 'ضمان 5 سنين'
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.offer.status, 'pending');
  assert.equal(res.body.offer.unit, 'قطعة', 'unit always comes from the master catalog');
  assert.equal(res.body.offer.itemName, 'خلاط مياه حراري');
  ctx.offerId = res.body.offer.id;

  res = await ctx.supplier2.post('/api/offers', {
    categoryId: plumbing.id,
    masterItemId: mixer.id,
    classType: 'B',
    material: 'نحاس صيني',
    price: 1100,
    unitConfirmed: true,
    stock: 1000
  });
  assert.equal(res.status, 201);
  ctx.offer2Id = res.body.offer.id;

  // Admins were notified about the new offers
  const adminNotes = await models.Notification.find({ user: ctx.admin2Id, message: /عرض جديد/ });
  assert.ok(adminNotes.length >= 2);
});

test('pending offers are invisible to contractors until approved', async () => {
  let res = await ctx.contractor.get('/api/offers');
  assert.equal(res.status, 200);
  assert.equal(res.body.offers.some((o) => o.id === ctx.offerId), false);
  assert.ok(res.body.analysis, 'analysis section always present');
  assert.ok(res.body.analysis.summaryMessage.length > 0, 'empty comparison explains itself');

  res = await ctx.supplier.patch(`/api/admin/offers/${ctx.offerId}/status`, { status: 'approved' });
  assert.equal(res.status, 403, 'suppliers cannot approve offers');

  for (const id of [ctx.offerId, ctx.offer2Id]) {
    res = await ctx.admin.patch(`/api/admin/offers/${id}/status`, { status: 'approved' });
    assert.equal(res.status, 200);
  }

  const note = await models.Notification.findOne({ user: ctx.supplierId, message: /تمت الموافقة/ });
  assert.ok(note, 'supplier notified of approval');

  res = await ctx.contractor.get('/api/offers');
  assert.ok(res.body.offers.some((o) => o.id === ctx.offerId));
  const item = res.body.analysis.items.find((i) => i.masterItemId === ctx.mixer.id);
  assert.equal(item.comparable, true);
  assert.equal(item.cheapest.price, 1100);
  assert.equal(item.priciest.price, 1500);
  assert.equal(item.average.price, 1300);
});

test('nearest sorting uses $geoNear and reports km distance', async () => {
  const res = await ctx.contractor.get('/api/offers?lat=30.06&lng=31.24&sort=nearest');
  assert.equal(res.status, 200);
  assert.equal(res.body.locationActive, true);
  const [first, second] = res.body.offers;
  assert.equal(first.id, ctx.offerId, 'closest supplier first');
  assert.ok(typeof first.distanceKm === 'number' && first.distanceKm < second.distanceKm);
  assert.ok(first.badges.includes('nearest'));
  assert.ok(first.badges.includes('bestValue'), 'nearest non-cheapest gets best value');
  assert.ok(second.badges.includes('cheapest'));
});

test('contractor places an order with snapshotted price; supplier is notified', async () => {
  let res = await ctx.contractor.post('/api/orders', {
    offerId: ctx.offerId,
    quantity: 10,
    note: 'التسليم الصبح',
    deliveryLocation: { lat: 30.06, lng: 31.24 },
    deliveryAddress: 'مدينة نصر - عمارة 5'
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const order = res.body.order;
  ctx.orderId = order.id;
  assert.equal(order.status, 'pending');
  assert.equal(order.itemName, 'خلاط مياه حراري');
  assert.equal(order.unit, 'قطعة');
  assert.equal(order.unitPrice, 1500);
  assert.equal(order.originalTotal, 15000);
  assert.equal(order.supplierDetailsVisible, false);
  assert.equal(order.supplier.paymentNumber, undefined, 'payment hidden before confirmation');

  res = await ctx.supplier.get('/api/notifications');
  assert.ok(res.body.unreadCount >= 1);
  assert.ok(res.body.notifications.some((n) => n.message.includes('طلب جديد') && n.link === `/orders/${ctx.orderId}`));

  // Later price change on the offer must not touch the order
  await models.Offer.updateOne({ _id: ctx.offerId }, { $set: { price: 9999 } });
  res = await ctx.contractor.get(`/api/orders/${ctx.orderId}`);
  assert.equal(res.body.order.unitPrice, 1500);
});

test('ownership: other contractors cannot see the order', async () => {
  const outsider = await createClient(app);
  await outsider.post('/api/auth/register', { ...contractorData, email: `outsider-${unique}@wasla.test` });
  const outsiderUser = await models.User.findOne({ email: `outsider-${unique}@wasla.test` });
  await models.User.updateOne({ _id: outsiderUser._id }, { $set: { status: 'approved' } });
  ctx.outsider = outsider;
  const res = await outsider.get(`/api/orders/${ctx.orderId}`);
  assert.equal(res.status, 403);
  const list = await outsider.get('/api/orders');
  assert.equal(list.body.orders.length, 0);
});

test('only pending → confirmed is allowed and payment info appears after confirmation', async () => {
  // Contractor cannot deliver before confirmation
  let res = await ctx.contractor.agent
    .post(`/api/orders/${ctx.orderId}/deliver`)
    .set('X-CSRF-Token', ctx.contractor.csrf)
    .field('driverName', 'سيد')
    .field('deliveredQuantity', '10')
    .attach('signature', await signatureImage(), { filename: 'signature.png', contentType: 'image/png' });
  assert.equal(res.status, 409);

  res = await ctx.supplier2.post(`/api/orders/${ctx.orderId}/confirm`, {
    expectedDelivery: new Date(Date.now() + 86400000).toISOString(),
    transportFee: 0
  });
  assert.equal(res.status, 403, 'another supplier cannot confirm');

  res = await ctx.supplier.post(`/api/orders/${ctx.orderId}/confirm`, { expectedDelivery: '2001-01-01T10:00:00Z', transportFee: 0 });
  assert.equal(res.status, 400, 'past dates rejected');

  const expected = new Date(Date.now() + 2 * 86400000);
  res = await ctx.supplier.post(`/api/orders/${ctx.orderId}/confirm`, { expectedDelivery: expected.toISOString() });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.order.status, 'confirmed');
  res = await ctx.contractor.post(`/api/orders/${ctx.orderId}/cancel`, {});
  assert.equal(res.status, 409, 'confirmed orders cannot be cancelled');

  res = await ctx.contractor.get(`/api/orders/${ctx.orderId}`);
  const order = res.body.order;
  assert.equal(order.supplierDetailsVisible, true);
  assert.equal(order.supplier.paymentNumber, supplierData.paymentNumber);
  assert.equal(order.supplier.accountNumber, supplierData.accountNumber);
  assert.equal(order.supplier.phone, supplierData.phone);
  assert.equal(new Date(order.expectedDelivery).getTime(), expected.getTime());
  assert.equal(order.deliveryPin, null, 'contractor never sees the delivery PIN');

  res = await ctx.supplier.get(`/api/orders/${ctx.orderId}`);
  assert.match(res.body.order.deliveryPin, /^\d{4}$/, 'supplier sees the PIN');
  ctx.pin = res.body.order.deliveryPin;

  // Not received before a driver loaded it at the warehouse and set off.
  res = await ctx.contractor.agent
    .post(`/api/orders/${ctx.orderId}/deliver`)
    .set('X-CSRF-Token', ctx.contractor.csrf)
    .field('driverName', 'سيد')
    .field('deliveredQuantity', '10')
    .attach('signature', await signatureImage(), { filename: 'signature.png', contentType: 'image/png' });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'NOT_PICKED_UP');
  await markPickedUp(ctx.orderId);

  res = await ctx.supplier.post(`/api/orders/${ctx.orderId}/reject`, {});
  assert.equal(res.status, 409, 'cannot reject a confirmed order');
});

test('delivery only on the agreed day; the supplier moves the date', async () => {
  // Confirmed for the day after tomorrow: confirming receipt today is refused
  let res = await ctx.contractor.agent
    .post(`/api/orders/${ctx.orderId}/deliver`)
    .set('X-CSRF-Token', ctx.contractor.csrf)
    .field('deliveredQuantity', '10')
    .field('driverName', 'سيد')
    .attach('signature', await signatureImage(), { filename: 'signature.png', contentType: 'image/png' });
  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.equal(res.body.error.code, 'WRONG_DAY');

  res = await ctx.contractor.post(`/api/orders/${ctx.orderId}/schedule-request`, {});
  assert.equal(res.status, 200);
  res = await ctx.supplier.get('/api/notifications');
  assert.ok(res.body.notifications.some((n) => n.message.includes('عدّل الميعاد')));

  res = await ctx.contractor.patch(`/api/orders/${ctx.orderId}/schedule`, { expectedDelivery: new Date().toISOString() });
  assert.equal(res.status, 403, 'contractors cannot move the date');
  res = await ctx.supplier2.patch(`/api/orders/${ctx.orderId}/schedule`, { expectedDelivery: new Date().toISOString() });
  assert.equal(res.status, 403, 'another supplier cannot move it');
  res = await ctx.supplier.patch(`/api/orders/${ctx.orderId}/schedule`, { expectedDelivery: '2001-01-01T10:00:00Z' });
  assert.equal(res.status, 400, 'no past days');
  res = await ctx.supplier.patch(`/api/orders/${ctx.orderId}/schedule`, { expectedDelivery: new Date(Date.now() + 60000).toISOString(), reason: 'العربية خرجت بدري' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  res = await ctx.contractor.get('/api/notifications');
  assert.ok(res.body.notifications.some((n) => n.message.includes('غيّر ميعاد')));
});

test('delivery confirmation validates the signature and uploads', async () => {
  let res = await ctx.contractor.agent
    .post(`/api/orders/${ctx.orderId}/deliver`)
    .set('X-CSRF-Token', ctx.contractor.csrf)
    .field('driverName', 'سيد السواق')
    .field('deliveryPin', ctx.pin)
    .field('deliveredQuantity', '10')
    .attach('signature', await blankSignature(), { filename: 'signature.png', contentType: 'image/png' });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'EMPTY_SIGNATURE');

  res = await ctx.contractor.agent
    .post(`/api/orders/${ctx.orderId}/deliver`)
    .set('X-CSRF-Token', ctx.contractor.csrf)
    .field('driverName', 'سيد السواق')
    .field('deliveryPin', ctx.pin)
    .field('deliveredQuantity', '7');
  assert.equal(res.status, 400, 'signature required');

  res = await ctx.contractor.agent
    .post(`/api/orders/${ctx.orderId}/deliver`)
    .set('X-CSRF-Token', ctx.contractor.csrf)
    .field('driverName', 'سيد السواق')
    .field('deliveryPin', ctx.pin)
    .field('deliveredQuantity', '11')
    .attach('signature', await signatureImage(), { filename: 'signature.png', contentType: 'image/png' });
  assert.equal(res.status, 400, 'cannot receive more than ordered');

  res = await ctx.contractor.agent
    .post(`/api/orders/${ctx.orderId}/deliver`)
    .set('X-CSRF-Token', ctx.contractor.csrf)
    .field('driverName', 'سيد السواق')
    .field('deliveryPin', ctx.pin)
    .field('deliveredQuantity', '7')
    .attach('signature', await signatureImage(), { filename: 'signature.png', contentType: 'image/png' })
    .attach('photo', Buffer.from('MZ-not-an-image-at-all-really'), { filename: 'evil.jpg', contentType: 'image/jpeg' });
  assert.equal(res.status, 400, 'fake image rejected by magic bytes');

  const outsiderRes = await ctx.outsider.agent
    .post(`/api/orders/${ctx.orderId}/deliver`)
    .set('X-CSRF-Token', ctx.outsider.csrf)
    .field('driverName', 'x')
    .field('deliveredQuantity', '1')
    .attach('signature', await signatureImage(), { filename: 'signature.png', contentType: 'image/png' });
  assert.equal(outsiderRes.status, 403);

  assert.equal(await models.Upload.countDocuments({ order: ctx.orderId }), 0, 'no orphan uploads after failures');
});

test('delivery PIN: wrong codes are counted, locked after 5, and the supplier can issue a new one', async () => {
  const wrong = ctx.pin === '0000' ? '1111' : '0000';
  const attempt = async (pin) =>
    ctx.contractor.agent
      .post(`/api/orders/${ctx.orderId}/deliver`)
      .set('X-CSRF-Token', ctx.contractor.csrf)
      .field('driverName', 'سيد السواق')
      .field('deliveryPin', pin)
      .field('deliveredQuantity', '10')
      .attach('signature', await signatureImage(), { filename: 'signature.png', contentType: 'image/png' });

  let res = await attempt('12');
  assert.equal(res.status, 400, 'PIN must be 4 digits');
  for (let i = 1; i <= 5; i += 1) {
    res = await attempt(wrong);
    assert.equal(res.status, 400);
  }
  assert.match(res.body.error.message, /اتقفل/);
  res = await attempt(ctx.pin);
  assert.equal(res.status, 423, 'even the right PIN is refused once locked');
  assert.ok(await models.Notification.findOne({ user: ctx.supplierId, message: /اتقفل/ }), 'supplier told about the lock');

  res = await ctx.contractor.post(`/api/orders/${ctx.orderId}/pin`, {});
  assert.equal(res.status, 403, 'contractor cannot issue a PIN');
  res = await ctx.supplier.post(`/api/orders/${ctx.orderId}/pin`, {});
  assert.equal(res.status, 200);
  assert.equal(res.body.order.deliveryPinLocked, false);
  ctx.pin = res.body.order.deliveryPin;
  assert.match(ctx.pin, /^\d{4}$/);

  // Arabic-Indic digits are accepted for the code
  const arabic = ctx.pin.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
  res = await ctx.contractor.agent
    .post(`/api/orders/${ctx.orderId}/deliver`)
    .set('X-CSRF-Token', ctx.contractor.csrf)
    .field('driverName', 'سيد السواق')
    .field('deliveryPin', arabic)
    .field('deliveredQuantity', '7')
    .attach('signature', await signatureImage(), { filename: 'signature.png', contentType: 'image/png' });
  assert.equal(res.status, 400, 'right PIN, but a shortage without a photo');
  assert.ok(res.body.error.details.fields.photo, 'shortage requires a photo');
  assert.equal(await models.Upload.countDocuments({ order: ctx.orderId }), 0);
});

test('shortage delivery: server computes the adjusted invoice and notifies supplier + all admins', async () => {
  const res = await ctx.contractor.agent
    .post(`/api/orders/${ctx.orderId}/deliver`)
    .set('X-CSRF-Token', ctx.contractor.csrf)
    .field('driverName', 'سيد السواق')
    .field('deliveryPin', ctx.pin)
    .field('deliveredQuantity', '7')
    .field('deliveryNote', 'كرتونة ناقصة')
    .field('lat', '30.087')
    .field('lng', '31.24')
    .field('accuracy', '20')
    .attach('signature', await signatureImage(), { filename: 'signature.png', contentType: 'image/png' })
    .attach('photo', await photoImage(), { filename: 'goods.jpg', contentType: 'image/jpeg' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const order = res.body.order;
  assert.equal(order.status, 'completed');
  assert.equal(order.deliveredQuantity, 7);
  assert.equal(order.finalInvoice, 10500, '1500 × 7, computed on the server');
  assert.equal(order.originalTotal, 15000);
  assert.equal(order.hasShortage, true);
  assert.equal(order.shortageQuantity, 3);
  assert.equal(order.shortageAmount, 4500);
  assert.equal(order.driverName, 'سيد السواق');
  assert.ok(order.driverSignatureId);
  assert.ok(order.driverPhotoId);
  assert.equal(order.sealed, true);
  assert.equal(order.deliveryPin, null);
  assert.equal(order.deliveryCheck.pinVerified, true);
  assert.equal(order.deliveryCheck.locationMissing, false);
  assert.ok(order.deliveryCheck.distanceKm > 2.5 && order.deliveryCheck.distanceKm < 3.5, String(order.deliveryCheck.distanceKm));
  assert.equal(order.deliveryCheck.farFromSite, true);
  assert.equal(order.deliveryCheck.ip, undefined, 'IP is admin-only');
  assert.ok(await models.Notification.findOne({ message: /بعيد عن موقع المشروع/ }), 'admins told about a far confirmation');
  ctx.signatureId = order.driverSignatureId;
  ctx.photoId = order.driverPhotoId;

  const uploads = await models.Upload.find({ order: ctx.orderId }).select('+data');
  assert.equal(uploads.length, 2);
  uploads.forEach((u) => {
    assert.ok(Buffer.isBuffer(u.data) && u.data.length > 0 && u.size <= 2 * 1024 * 1024, 'stored in MongoDB');
  });

  const supplierNote = await models.Notification.findOne({ user: ctx.supplierId, message: /بعجز/ });
  assert.ok(supplierNote, 'supplier notified of shortage');
  assert.match(supplierNote.message, /عجز/);
  assert.match(supplierNote.message, /الفاتورة النهائية/);

  for (const adminId of [ctx.admin2Id]) {
    const n = await models.Notification.findOne({ user: adminId, message: /عجز/ });
    assert.ok(n, 'every admin notified');
  }
  const seededAdmin = await models.User.findOne({ email: ADMIN_EMAIL });
  assert.ok(await models.Notification.findOne({ user: seededAdmin._id, message: /عجز/ }));

  const again = await ctx.contractor.agent
    .post(`/api/orders/${ctx.orderId}/deliver`)
    .set('X-CSRF-Token', ctx.contractor.csrf)
    .field('driverName', 'سيد السواق')
    .field('deliveryPin', ctx.pin)
    .field('deliveredQuantity', '7')
    .attach('signature', await signatureImage(), { filename: 'signature.png', contentType: 'image/png' });
  assert.equal(again.status, 409, 'cannot complete twice');
});

test('delivery seal: valid as stored, broken by any later edit', async () => {
  let res = await ctx.contractor.get(`/api/admin/orders/${ctx.orderId}/seal`);
  assert.equal(res.status, 403, 'admin only');
  res = await ctx.admin.get(`/api/admin/orders/${ctx.orderId}/seal`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual([res.body.sealed, res.body.valid], [true, true]);

  await models.Order.updateOne({ _id: ctx.orderId }, { $set: { deliveredQuantity: 10, finalInvoice: 15000 } });
  res = await ctx.admin.get(`/api/admin/orders/${ctx.orderId}/seal`);
  assert.equal(res.body.valid, false, 'edited quantity is detected');
  await models.Order.updateOne({ _id: ctx.orderId }, { $set: { deliveredQuantity: 7, finalInvoice: 10500 } });
  res = await ctx.admin.get(`/api/admin/orders/${ctx.orderId}/seal`);
  assert.equal(res.body.valid, true, 'restoring the data restores the seal');

  const sig = await models.Upload.findById(ctx.signatureId).select('+data');
  const original = Buffer.from(sig.data);
  const changed = Buffer.from(original);
  changed[changed.length - 20] ^= 0xff;
  await models.Upload.updateOne({ _id: ctx.signatureId }, { $set: { data: changed } });
  res = await ctx.admin.get(`/api/admin/orders/${ctx.orderId}/seal`);
  assert.equal(res.body.valid, false, 'swapped signature image is detected');
  await models.Upload.updateOne({ _id: ctx.signatureId }, { $set: { data: original } });
});

test('uploads are private and authorized per order', async () => {
  let res = await request(app).get(`/api/uploads/${ctx.signatureId}`);
  assert.equal(res.status, 401);

  res = await ctx.outsider.get(`/api/uploads/${ctx.signatureId}`);
  assert.equal(res.status, 404);

  for (const client of [ctx.contractor, ctx.supplier, ctx.admin]) {
    res = await client.get(`/api/uploads/${ctx.photoId}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'image/jpeg');
  }
  res = await ctx.supplier.get(`/api/uploads/${ctx.signatureId}`);
  assert.equal(res.headers['content-type'], 'image/png');
});

test('admin dashboard: stats and shortage section', async () => {
  let res = await ctx.admin.get('/api/admin/stats');
  assert.equal(res.status, 200);
  const s = res.body.stats;
  assert.ok(s.contractors >= 2);
  assert.ok(s.suppliers >= 2);
  assert.ok(s.approvedOffers >= 2);
  assert.ok(s.totalOrders >= 1);
  assert.ok(s.completedValue >= 10500);
  assert.ok(s.shortageOrders >= 1);

  res = await ctx.admin.get('/api/admin/orders?shortage=1');
  const row = res.body.orders.find((o) => o.id === ctx.orderId);
  assert.ok(row);
  assert.equal(row.contractor.phone, contractorData.phone);
  assert.equal(row.supplier.phone, supplierData.phone);
  assert.equal(row.driverName, 'سيد السواق');
  assert.equal(row.finalInvoice, 10500);
  assert.equal(row.originalTotal, 15000);
});

test('order schema rejects statuses outside the four allowed', async () => {
  const order = await models.Order.findById(ctx.orderId);
  order.status = 'delivered';
  await assert.rejects(order.validate());
  order.status = 'disputed';
  await assert.rejects(order.validate());
});

test('cart: one order with several lines from one supplier, delivered per line', async () => {
  // A second approved offer from the same supplier
  let res = await ctx.supplier.get(`/api/catalog/items?category=${ctx.plumbing.id}`);
  const other = res.body.items.find((i) => i.id !== ctx.mixer.id);
  res = await ctx.supplier.post('/api/offers', {
    categoryId: ctx.plumbing.id,
    masterItemId: other.id,
    classType: 'A',
    material: 'بلاستيك',
    price: 250.5,
    unitConfirmed: true,
    stock: 1000
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const secondOffer = res.body.offer.id;
  res = await ctx.admin.patch(`/api/admin/offers/${secondOffer}/status`, { status: 'approved' });
  assert.equal(res.status, 200);
  const firstPrice = (await models.Offer.findById(ctx.offerId)).price;

  const base = { deliveryLocation: { lat: 30.06, lng: 31.24 }, deliveryAddress: 'التجمع' };
  res = await ctx.contractor.post('/api/orders', { ...base, items: [{ offerId: ctx.offerId, quantity: 1 }, { offerId: ctx.offer2Id, quantity: 1 }] });
  assert.equal(res.status, 400, 'lines from two suppliers are refused');
  res = await ctx.contractor.post('/api/orders', { ...base, items: [{ offerId: ctx.offerId, quantity: 1 }, { offerId: ctx.offerId, quantity: 2 }] });
  assert.equal(res.status, 400, 'duplicate lines are refused');

  res = await ctx.contractor.post('/api/orders', { ...base, items: [{ offerId: ctx.offerId, quantity: 2 }, { offerId: secondOffer, quantity: 4 }] });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  let order = res.body.order;
  assert.equal(order.items.length, 2);
  assert.equal(order.items[1].unitPrice, 250.5, 'price snapshot per line');
  assert.equal(order.originalTotal, firstPrice * 2 + 1002);
  assert.match(order.itemName, /منتج تاني/);
  const cartOrderId = order.id;
  assert.ok(await models.Notification.findOne({ user: ctx.supplierId, link: `/orders/${cartOrderId}` }), 'supplier notified once');

  // Later price change does not touch the lines
  await models.Offer.updateOne({ _id: secondOffer }, { $set: { price: 1 } });

  res = await ctx.supplier.post(`/api/orders/${cartOrderId}/confirm`, { expectedDelivery: new Date(Date.now() + 60000).toISOString(), transportFee: 0 });
  await markPickedUp(cartOrderId);
  assert.equal(res.status, 200);
  res = await ctx.supplier.get(`/api/orders/${cartOrderId}`);
  const pin = res.body.order.deliveryPin;
  const [l1, l2] = res.body.order.items;

  const deliver = async (items, withPhoto) => {
    let r = ctx.contractor.agent
      .post(`/api/orders/${cartOrderId}/deliver`)
      .set('X-CSRF-Token', ctx.contractor.csrf)
      .field('driverName', 'محمود')
      .field('deliveryPin', pin)
      .field('items', JSON.stringify(items))
      .attach('signature', await signatureImage(), { filename: 'signature.png', contentType: 'image/png' });
    if (withPhoto) r = r.attach('photo', await photoImage(), { filename: 'goods.jpg', contentType: 'image/jpeg' });
    return r;
  };
  res = await deliver([{ id: l1.id, deliveredQuantity: 2 }], true);
  assert.equal(res.status, 400, 'every line needs a delivered quantity');
  res = await deliver([{ id: l1.id, deliveredQuantity: 2 }, { id: l2.id, deliveredQuantity: 5 }], true);
  assert.equal(res.status, 400, 'cannot receive more than ordered on a line');
  res = await deliver([{ id: l1.id, deliveredQuantity: 2 }, { id: l2.id, deliveredQuantity: 3 }], false);
  assert.equal(res.status, 400, 'shortage on any line needs a photo');
  res = await deliver([{ id: l1.id, deliveredQuantity: 2 }, { id: l2.id, deliveredQuantity: 3 }], true);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  order = res.body.order;
  assert.equal(order.status, 'completed');
  assert.equal(order.items[0].shortageQuantity, 0);
  assert.equal(order.items[1].deliveredQuantity, 3);
  assert.equal(order.items[1].shortageQuantity, 1);
  assert.equal(order.items[1].shortageAmount, 250.5);
  assert.equal(order.finalInvoice, firstPrice * 2 + 751.5, 'server-side invoice from the snapshotted prices');
  assert.equal(order.hasShortage, true);
  assert.ok(await models.Notification.findOne({ user: ctx.admin2Id, message: /عجز 1|عجز ١/ }), 'admins told which line was short');

  res = await ctx.admin.get(`/api/admin/orders/${cartOrderId}/seal`);
  assert.deepEqual([res.body.sealed, res.body.valid], [true, true]);
  await models.Order.updateOne({ _id: cartOrderId, 'items._id': l2.id }, { $set: { 'items.$.deliveredQuantity': 4 } });
  res = await ctx.admin.get(`/api/admin/orders/${cartOrderId}/seal`);
  assert.equal(res.body.valid, false, 'editing one line breaks the seal');
});

test('supplier rating: computed from delivery records and shown on offers', async () => {
  const supplierUser = await models.User.findById(ctx.supplierId).lean();
  assert.ok(supplierUser.rating && supplierUser.rating.computedAt, 'rating stored after deliveries');
  assert.equal(supplierUser.rating.completedOrders, 2);
  assert.equal(supplierUser.rating.fullDeliveryRate, 0, 'both deliveries had a shortage');
  assert.equal(supplierUser.rating.score ?? null, null, 'no score before 3 completed orders');

  let res = await ctx.supplier.get('/api/supplier/summary');
  assert.equal(res.status, 200);
  assert.equal(res.body.rating.completedOrders, 2);
  assert.equal(res.body.rating.score, null);
  assert.equal(res.body.ratingMinimum, 3);

  res = await ctx.contractor.get('/api/offers?sort=rating');
  assert.equal(res.status, 200);
  assert.equal(res.body.sort, 'rating');
  const mine = res.body.offers.find((o) => o.supplier.id === ctx.supplierId);
  assert.ok(mine, JSON.stringify(res.body.offers.map((o) => o.supplier)));
  assert.equal(mine.supplier.rating.completedOrders, 2);

  // Completed orders carry a short seal reference for the invoice
  res = await ctx.contractor.get(`/api/orders/${ctx.orderId}`);
  assert.match(res.body.order.sealRef, /^[A-F0-9]{12}$/);
});

test('price changes: approved offers wait for admin approval; orders keep their snapshot', async () => {
  const offer = await models.Offer.findById(ctx.offerId).lean();
  const oldPrice = offer.price;

  let res = await ctx.supplier2.patch(`/api/offers/${ctx.offerId}/price`, { price: 100 });
  assert.equal(res.status, 403, 'only the owner can change the price');

  res = await ctx.supplier.patch(`/api/offers/${ctx.offerId}/price`, { price: oldPrice + 500, note: 'زيادة المصنع' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.offer.price, oldPrice, 'still live at the old price');
  assert.equal(res.body.offer.pendingPrice.price, oldPrice + 500);
  assert.ok(await models.Notification.findOne({ user: ctx.admin2Id, message: /طالب يغيّر سعر/ }), 'admins notified');

  res = await ctx.contractor.get('/api/offers');
  const seen = res.body.offers.find((o) => o.id === ctx.offerId);
  assert.equal(seen.price, oldPrice, 'contractors see the approved price only');

  res = await ctx.admin.get('/api/admin/price-changes');
  assert.equal(res.status, 200);
  const row = res.body.offers.find((o) => o.id === ctx.offerId);
  assert.ok(row && row.market, 'market comparison included');
  res = await ctx.admin.get('/api/admin/stats');
  assert.ok(res.body.stats.pendingPriceChanges >= 1);

  res = await ctx.admin.patch(`/api/admin/offers/${ctx.offerId}/price-change`, { decision: 'reject', reason: 'أعلى من السوق' });
  assert.equal(res.status, 200);
  let stored = await models.Offer.findById(ctx.offerId).lean();
  assert.equal(stored.price, oldPrice);
  assert.equal(stored.pendingPrice?.price, undefined);
  assert.ok(await models.Notification.findOne({ user: ctx.supplierId, message: /أعلى من السوق/ }));

  res = await ctx.supplier.patch(`/api/offers/${ctx.offerId}/price`, { price: oldPrice - 100 });
  res = await ctx.admin.patch(`/api/admin/offers/${ctx.offerId}/price-change`, { decision: 'approve' });
  assert.equal(res.status, 200);
  stored = await models.Offer.findById(ctx.offerId).lean();
  assert.equal(stored.price, oldPrice - 100);
  assert.equal(stored.priceHistory.at(-1).from, oldPrice);
  assert.equal(stored.priceHistory.at(-1).to, oldPrice - 100);

  res = await ctx.admin.patch(`/api/admin/offers/${ctx.offerId}/price-change`, { decision: 'approve' });
  assert.equal(res.status, 409, 'nothing left to approve');

  // Existing orders keep their price
  const order = await models.Order.findById(ctx.orderId).lean();
  assert.notEqual(order.unitPrice, oldPrice - 100);

  // Withdraw a request
  await ctx.supplier.patch(`/api/offers/${ctx.offerId}/price`, { price: oldPrice });
  res = await ctx.supplier.del(`/api/offers/${ctx.offerId}/price`);
  assert.equal(res.status, 200);
  stored = await models.Offer.findById(ctx.offerId).lean();
  assert.equal(stored.pendingPrice?.price, undefined);
});

test('contractor cancels a pending order; it stays "rejected" with cancelledBy and is not held against the supplier', async () => {
  let res = await ctx.contractor.post('/api/orders', { offerId: ctx.offerId, quantity: 1, deliveryLocation: { lat: 30.06, lng: 31.24 } });
  assert.equal(res.status, 201);
  const id = res.body.order.id;
  const ratingBefore = (await models.User.findById(ctx.supplierId).lean()).rating;

  res = await ctx.supplier.post(`/api/orders/${id}/cancel`, {});
  assert.equal(res.status, 403, 'suppliers use reject, not cancel');
  res = await ctx.outsider.post(`/api/orders/${id}/cancel`, {});
  assert.ok([401, 403, 404].includes(res.status), 'other contractors cannot cancel');

  res = await ctx.contractor.post(`/api/orders/${id}/cancel`, { reason: 'غيرت المورد' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.order.status, 'rejected');
  assert.equal(res.body.order.cancelledBy, 'contractor');
  assert.ok(await models.Notification.findOne({ user: ctx.supplierId, message: /لغى طلب/ }), 'supplier told');
  res = await ctx.contractor.post(`/api/orders/${id}/cancel`, {});
  assert.equal(res.status, 409, 'only pending orders can be cancelled');

  const ratingAfter = (await models.User.findById(ctx.supplierId).lean()).rating;
  assert.equal(ratingAfter.decidedOrders, ratingBefore.decidedOrders, 'cancellations do not change the rating');
});

test('order again returns the old lines with today\'s offers', async () => {
  let res = await ctx.supplier.get(`/api/orders/${ctx.orderId}/reorder`);
  assert.equal(res.status, 403);
  res = await ctx.contractor.get(`/api/orders/${ctx.orderId}/reorder`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.available.length, 1);
  assert.equal(res.body.available[0].offer.id, ctx.offerId);
  assert.equal(res.body.available[0].quantity, 10);
  assert.notEqual(res.body.available[0].offer.price, res.body.available[0].oldPrice, 'current price, old price shown for comparison');
});

test('bulk price update: own offers only, approved ones wait for approval', async () => {
  const before = await models.Offer.findById(ctx.offerId).lean();
  let res = await ctx.supplier.patch('/api/offers/prices', {
    changes: [
      { id: ctx.offerId, price: before.price + 250 },
      { id: ctx.offer2Id, price: 1 }
    ],
    note: 'تحديث الأسبوع'
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.result.requested, 1);
  assert.equal(res.body.result.skipped.length, 1, 'someone else\'s offer is skipped');
  const after = await models.Offer.findById(ctx.offerId).lean();
  assert.equal(after.price, before.price, 'live price unchanged until approval');
  assert.equal(after.pendingPrice.price, before.price + 250);
  assert.equal((await models.Offer.findById(ctx.offer2Id).lean()).price, 1100, 'other supplier untouched');
  await ctx.supplier.del(`/api/offers/${ctx.offerId}/price`);

  res = await ctx.supplier.patch('/api/offers/prices', { changes: [] });
  assert.equal(res.status, 400);
});

test('contractor saved sites: add, use, delete', async () => {
  let res = await ctx.contractor.post('/api/auth/sites', { name: 'عمارة التجمع', address: 'التجمع الخامس', location: { lat: 30.02, lng: 31.47 } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const site = res.body.user.sites.find((s) => s.name === 'عمارة التجمع');
  assert.ok(site && site.location.lat === 30.02);
  res = await ctx.contractor.get('/api/auth/me');
  assert.ok(res.body.user.sites.some((s) => s.id === site.id), 'sites come with the user');

  res = await ctx.supplier.post('/api/auth/sites', { name: 'x موقع', location: { lat: 30, lng: 31 } });
  assert.equal(res.status, 403, 'contractors only');
  res = await ctx.contractor.post('/api/auth/sites', { name: 'م', location: { lat: 30, lng: 31 } });
  assert.equal(res.status, 400, 'name too short');

  res = await ctx.contractor.del(`/api/auth/sites/${site.id}`);
  assert.equal(res.status, 200);
  assert.ok(!res.body.user.sites.some((s) => s.id === site.id));
});

test('supplier rejection flow and offer deletion', async () => {
  let res = await ctx.contractor.post('/api/orders', {
    offerId: ctx.offer2Id,
    quantity: 2,
    deliveryLocation: { lat: 30.06, lng: 31.24 }
  });
  assert.equal(res.status, 201);
  const id = res.body.order.id;
  res = await ctx.supplier2.post(`/api/orders/${id}/reject`, { reason: 'مش متوفر' });
  assert.equal(res.status, 200);
  assert.equal(res.body.order.status, 'rejected');

  res = await ctx.supplier.del(`/api/offers/${ctx.offer2Id}`);
  assert.equal(res.status, 403, 'cannot delete someone else’s offer');
  res = await ctx.supplier2.del(`/api/offers/${ctx.offer2Id}`);
  assert.equal(res.status, 200);
  res = await ctx.contractor.get(`/api/orders/${id}`);
  assert.equal(res.body.order.itemName, 'خلاط مياه حراري', 'order snapshot survives offer deletion');
});

test('master item deletion cascades to offers; categories delete only when empty', async () => {
  let res = await ctx.admin.post('/api/admin/categories', { name: `قسم تجربة ${unique}`, icon: '🧪' });
  assert.equal(res.status, 201);
  const categoryId = res.body.category.id;
  res = await ctx.admin.post('/api/admin/master-items', { categoryId, name: 'منتج تجربة', defaultUnit: 'قطعة' });
  assert.equal(res.status, 201);
  const itemId = res.body.item.id;

  res = await ctx.supplier.post('/api/offers', {
    categoryId,
    masterItemId: itemId,
    classType: 'C',
    material: 'خامة',
    price: 10,
    unitConfirmed: true,
    stock: 1000
  });
  assert.equal(res.status, 201);

  res = await ctx.admin.del(`/api/admin/categories/${categoryId}`);
  assert.equal(res.status, 409, 'category with items cannot be deleted');

  res = await ctx.admin.get(`/api/admin/master-items/${itemId}/impact`);
  assert.equal(res.body.impact.offers.total, 1);

  res = await ctx.admin.del(`/api/admin/master-items/${itemId}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.deletedOffers, 1);
  assert.equal(await models.Offer.countDocuments({ masterItem: itemId }), 0);

  res = await ctx.admin.del(`/api/admin/categories/${categoryId}`);
  assert.equal(res.status, 200);
});

test('notifications: mark one and mark all as read, scoped to the owner', async () => {
  let res = await ctx.supplier.get('/api/notifications');
  const someone = res.body.notifications[0];
  res = await ctx.contractor.post(`/api/notifications/${someone.id}/read`);
  assert.equal(res.status, 404, 'cannot mark another user’s notification');
  res = await ctx.supplier.post(`/api/notifications/${someone.id}/read`);
  assert.equal(res.status, 200);
  res = await ctx.supplier.post('/api/notifications/read-all');
  assert.equal(res.status, 200);
  res = await ctx.supplier.get('/api/notifications/unread-count');
  assert.equal(res.body.unreadCount, 0);
});

test('assistant answers with live offers and the user\'s own orders', async () => {
  let res = await ctx.contractor.post('/api/assistant/message', { message: 'أرخص خلاط مياه حراري' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const offers = res.body.reply.blocks.find((b) => b.type === 'offers');
  assert.ok(offers, 'offers block returned');
  assert.equal(offers.groups[0].item.name, 'خلاط مياه حراري');
  assert.ok(offers.groups[0].offers.length >= 1, 'real approved offers included');

  res = await ctx.contractor.post('/api/assistant/message', { message: 'طلباتي' });
  const orders = res.body.reply.blocks.find((b) => b.type === 'orders');
  assert.ok(orders.orders.every((o) => o.link.startsWith('/orders/')));

  res = await ctx.outsider.post('/api/assistant/message', { message: 'طلباتي' });
  assert.equal(res.body.reply.blocks.some((b) => b.type === 'orders'), false, 'never shows other users\' orders');

  res = await ctx.supplier.post('/api/assistant/message', { message: 'سعري فين من السوق' });
  assert.equal(res.status, 200);
  assert.ok(res.body.reply.text.length > 0);

  res = await ctx.admin.post('/api/assistant/message', { message: 'اهلا' });
  assert.equal(res.status, 403, 'assistant is for contractors and suppliers');

  res = await ctx.contractor.post('/api/assistant/message', { message: '' });
  assert.equal(res.status, 400);
});

test('reports: contractor spend per site, supplier sales, platform totals', async () => {
  // An order placed on a saved site is counted under it.
  let res = await ctx.contractor.post('/api/auth/sites', { name: 'فيلا زايد', location: { lat: 30.05, lng: 30.98 } });
  const site = res.body.user.sites.find((s) => s.name === 'فيلا زايد');
  res = await ctx.contractor.post('/api/orders', { offerId: ctx.offerId, quantity: 2, deliveryLocation: { lat: 30.05, lng: 30.98 }, siteId: site.id });
  assert.equal(res.status, 201);
  assert.equal(res.body.order.siteName, 'فيلا زايد');

  res = await ctx.contractor.get('/api/reports/contractor');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const r = res.body;
  const completed = await models.Order.find({ contractor: ctx.contractorId, status: 'completed' }).lean();
  const spent = completed.reduce((s, o) => s + o.finalInvoice, 0);
  assert.equal(r.totals.spent, Math.round(spent * 100) / 100, 'spend = final invoices of delivered orders');
  assert.ok(r.bySite.some((row) => row.siteId === site.id && row.orders === 1 && row.waiting > 0), 'order counted on its site');
  assert.ok(r.byMonth.length >= 1);
  assert.equal(r.orders.length, await models.Order.countDocuments({ contractor: ctx.contractorId }));

  res = await ctx.contractor.get('/api/reports/contractor?from=2000-01-01&to=2000-12-31');
  assert.equal(res.body.totals.orders, 0, 'date range filters by order date');
  res = await ctx.contractor.get('/api/reports/contractor?from=2026-12-31&to=2026-01-01');
  assert.equal(res.status, 400, 'from must be before to');

  res = await ctx.supplier.get('/api/reports/supplier');
  assert.equal(res.status, 200);
  const sold = await models.Order.find({ supplier: ctx.supplierId, status: 'completed' }).lean();
  assert.equal(res.body.totals.spent, Math.round(sold.reduce((s, o) => s + o.finalInvoice, 0) * 100) / 100);
  assert.ok(res.body.byProduct.length >= 1, 'per-product sales from delivered lines');

  res = await ctx.supplier.get('/api/reports/admin');
  assert.equal(res.status, 403);
  res = await ctx.contractor.get('/api/reports/supplier');
  assert.equal(res.status, 403);
  res = await ctx.admin.get('/api/reports/admin');
  assert.equal(res.status, 200);
  assert.equal(res.body.totals.orders, await models.Order.countDocuments({}));
  assert.ok(res.body.bySupplier.length >= 1 && res.body.byCategory.length >= 1);
});

test('order messages: parties and admins only, photo allowed, immutable, unread counts, quiet notifications', async () => {
  const orderId = ctx.orderId;
  let res = await ctx.supplier2.get(`/api/orders/${orderId}/messages`);
  assert.equal(res.status, 404, 'other suppliers cannot see the thread');

  res = await ctx.contractor.post(`/api/orders/${orderId}/messages`, { body: '' });
  assert.equal(res.status, 400, 'empty message refused');
  res = await ctx.contractor.post(`/api/orders/${orderId}/messages`, { body: 'السواق وصل؟' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.message.mine, true);
  res = await ctx.contractor.post(`/api/orders/${orderId}/messages`, { body: 'رد عليا لو سمحت' });
  const notes = await models.Notification.countDocuments({ user: ctx.supplierId, link: `/orders/${orderId}#messages` });
  assert.equal(notes, 1, 'one notification while the first is unread');

  res = await ctx.supplier.get('/api/orders');
  const row = res.body.orders.find((o) => o.id === orderId);
  assert.equal(row.unreadMessages, 2);
  res = await ctx.supplier.get(`/api/orders/${orderId}/messages`);
  assert.equal(res.body.messages.length, 2);
  assert.equal(res.body.messages[0].senderRole, 'contractor');
  res = await ctx.supplier.get('/api/orders');
  assert.equal(res.body.orders.find((o) => o.id === orderId).unreadMessages, 0, 'opening the thread marks it read');

  // Supplier replies with a photo
  res = await ctx.supplier.agent
    .post(`/api/orders/${orderId}/messages`)
    .set('X-CSRF-Token', ctx.supplier.csrf)
    .field('body', 'ده البون')
    .attach('image', await photoImage(), { filename: 'bon.jpg', contentType: 'image/jpeg' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const imageId = res.body.message.imageId;
  assert.ok(imageId);
  res = await ctx.contractor.get(`/api/uploads/${imageId}`);
  assert.equal(res.status, 200, 'contractor can open the photo');
  res = await ctx.supplier2.get(`/api/uploads/${imageId}`);
  assert.equal(res.status, 404, 'outsiders cannot');

  // Admin can read and reply (as Wasla)
  res = await ctx.admin.post(`/api/orders/${orderId}/messages`, { body: 'الإدارة متابعة' });
  assert.equal(res.status, 201);
  res = await ctx.contractor.get(`/api/orders/${orderId}/messages`);
  assert.equal(res.body.messages.at(-1).senderName, 'إدارة وصلة');

  // Immutable
  await assert.rejects(models.OrderMessage.updateOne({ order: orderId }, { $set: { body: 'متعدلة' } }));
  await assert.rejects(models.OrderMessage.deleteMany({ order: orderId }));
  assert.equal(await models.OrderMessage.countDocuments({ order: orderId }), 4);
});

test('demo data and BOQ: match lines, three plans, admin-only demo tools', async () => {
  let res = await ctx.contractor.post('/api/admin/demo', {});
  assert.equal(res.status, 403, 'admin only');
  res = await ctx.admin.post('/api/admin/demo', {});
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.ok(res.body.createdOffers > 5);
  assert.equal(res.body.accounts.length, 3);
  assert.ok(res.body.accounts.every((a) => /reset-password\?token=/.test(a.setPasswordUrl)), 'set-password links, no passwords');
  const demoSupplierIds = res.body.accounts.filter((a) => a.role === 'supplier').map((a) => a.id);
  res = await ctx.admin.post('/api/admin/demo', {});
  assert.equal(res.body.createdOffers, 0, 'running it again adds nothing');

  res = await ctx.supplier.post('/api/boq/match', { lines: [{ name: 'x', quantity: 1 }] });
  assert.equal(res.status, 403, 'suppliers cannot use the BOQ');
  res = await ctx.contractor.post('/api/boq/match', {
    lines: [
      { name: 'حديد تسليح ١٦ مم', quantity: 20, unit: 'طن' },
      { name: 'سيراميك ارضيات', quantity: 120, unit: 'م2' },
      { name: 'حاجة مش في الكتالوج خالص', quantity: 3 }
    ]
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const [steel, tiles, unknownLine] = res.body.lines;
  assert.equal(steel.confidence, 'high');
  assert.match(steel.match.name, /16/);
  assert.equal(tiles.confidence, 'high');
  assert.equal(unknownLine.confidence, 'none');

  res = await ctx.contractor.post('/api/boq/price', {
    lines: [
      { masterItemId: steel.match.id, quantity: 20, text: steel.text },
      { masterItemId: tiles.match.id, quantity: 120, text: tiles.text }
    ],
    location: { lat: 30.0074, lng: 31.4913 }
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const ids = res.body.plans.map((p) => p.id);
  assert.deepEqual(ids, ['cheapest', 'fewest', 'nearest']);
  const cheapest = res.body.plans[0];
  const fewest = res.body.plans[1];
  assert.ok(cheapest.total <= fewest.total, 'cheapest is never more expensive');
  assert.ok(fewest.supplierCount <= cheapest.supplierCount, 'fewest uses no more suppliers');
  cheapest.lines.forEach((l) => assert.equal(l.total, Math.round(l.unitPrice * l.quantity * 100) / 100));

  res = await ctx.admin.post('/api/boq/price', { lines: [{ masterItemId: steel.match.id, quantity: 1 }] });
  assert.equal(res.status, 200, 'admins can try it');

  res = await ctx.admin.del('/api/admin/demo');
  assert.equal(res.status, 200);
  assert.equal(res.body.users, 3);
  assert.equal(await models.Offer.countDocuments({ supplier: { $in: demoSupplierIds } }), 0);
  assert.equal(await models.User.countDocuments({ isDemo: true }), 0);
});

test('forgot password: same answer for any email; admin link resets once and signs out old sessions', async () => {
  const guest = await createClient(app);
  let res = await guest.post('/api/auth/forgot-password', { email: 'nobody@wasla.test' });
  assert.equal(res.status, 200);
  assert.equal(res.body.emailEnabled, false, 'email is off in tests');
  const known = await guest.post('/api/auth/forgot-password', { email: contractorData.email });
  assert.deepEqual(known.body, res.body, 'no way to tell which emails exist');

  const outsiderUser = await models.User.findOne({ email: `outsider-${unique}@wasla.test` });
  res = await ctx.contractor.post(`/api/admin/users/${outsiderUser._id}/reset-link`, {});
  assert.equal(res.status, 403, 'admin only');
  res = await ctx.admin.post(`/api/admin/users/${outsiderUser._id}/reset-link`, {});
  assert.equal(res.status, 200);
  const token = new URL(res.body.url).searchParams.get('token');
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  const stored = await models.PasswordReset.findOne({ user: outsiderUser._id });
  assert.notEqual(stored.tokenHash, token, 'only the hash is stored');

  res = await guest.post('/api/auth/reset-password', { token, password: 'short' });
  assert.equal(res.status, 400, 'password rules apply');
  assert.ok(await ctx.outsider.get('/api/auth/me').then((r) => r.body.user), 'still signed in before the reset');

  res = await guest.post('/api/auth/reset-password', { token, password: 'NewPassw0rd' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  res = await ctx.outsider.get('/api/auth/me');
  assert.equal(res.body.user, null, 'old sessions are signed out');
  res = await guest.post('/api/auth/reset-password', { token, password: 'NewPassw0rd2' });
  assert.equal(res.status, 400, 'a link works once');

  const fresh = await createClient(app);
  res = await fresh.post('/api/auth/login', { email: outsiderUser.email, password: contractorData.password });
  assert.equal(res.status, 401, 'old password no longer works');
  res = await fresh.post('/api/auth/login', { email: outsiderUser.email, password: 'NewPassw0rd' });
  assert.equal(res.status, 200, 'new password works');
});

test('push: public key, subscribe only to real push services, unsubscribe', async () => {
  let res = await ctx.supplier.get('/api/push/public-key');
  assert.equal(res.status, 200);
  assert.equal(Buffer.from(res.body.publicKey, 'base64url').length, 65);
  const again = await ctx.contractor.get('/api/push/public-key');
  assert.equal(again.body.publicKey, res.body.publicKey, 'one key pair, stored once');

  const keys = { p256dh: 'BOr8m3' + 'A'.repeat(81), auth: 'c2VjcmV0c2VjcmV0MTIzNA' };
  res = await ctx.supplier.post('/api/push/subscribe', { endpoint: 'https://169.254.169.254/latest/meta-data', keys });
  assert.equal(res.status, 400, 'arbitrary URLs are refused');
  const endpoint = `https://fcm.googleapis.com/fcm/send/test-${unique}`;
  res = await ctx.supplier.post('/api/push/subscribe', { endpoint, keys });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(await models.PushSubscription.countDocuments({ endpoint, user: ctx.supplierId }), 1);
  res = await ctx.supplier.post('/api/push/unsubscribe', { endpoint });
  assert.equal(res.status, 200);
  assert.equal(await models.PushSubscription.countDocuments({ endpoint }), 0);
});

test('logout destroys the session', async () => {
  let res = await ctx.contractor.post('/api/auth/logout');
  assert.equal(res.status, 200);
  res = await ctx.contractor.get('/api/auth/me');
  assert.equal(res.body.user, null);
  res = await ctx.contractor.get('/api/orders');
  assert.equal(res.status, 401);
});

test('drivers: confirmed orders open to all drivers, first to accept takes it; supplier can request one driver', async () => {
  const mkDriver = async (tag) => {
    const c = await createClient(app);
    const res = await c.post('/api/auth/register', {
      role: 'driver',
      name: `سواق ${tag}`,
      phone: '01055555555',
      email: `driver-${tag}-${unique}@wasla.test`,
      password: 'Driver1234',
      vehicleType: 'نص نقل',
      plate: 'أ ب ١٢٣'
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.user.role, 'driver');
    assert.equal(res.body.user.vehicle.type, 'نص نقل');
    await models.User.updateOne({ email: `driver-${tag}-${unique}@wasla.test` }, { $set: { status: 'approved' } });
    c.id = res.body.user.id;
    return c;
  };
  const licensed = (c) => models.User.updateOne({ _id: c.id }, { $set: { 'driverLicense.status': 'approved', 'driverLicense.license': new mongoose.Types.ObjectId() } });
  const d1 = await mkDriver('one');
  const d2 = await mkDriver('two');
  // No license yet: no jobs, and accepting is refused.
  let pre = await d1.get('/api/driver/orders?view=available');
  assert.equal(pre.body.license.status, 'missing');
  assert.equal(pre.body.orders.length, 0);
  await licensed(d1);
  await licensed(d2);
  // Driver without a vehicle type is refused
  const bad = await (await createClient(app)).post('/api/auth/register', { role: 'driver', name: 'x y', phone: '01055555555', email: `nov-${unique}@wasla.test`, password: 'Driver1234' });
  assert.equal(bad.status, 400);

  const newOrder = async () => {
    const r = await ctx.contractor.post('/api/orders', { offerId: ctx.offerId, quantity: 2, deliveryLocation: { lat: 30.06, lng: 31.24 } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    // Both test drivers drive a نص نقل: make that the truck this order needs.
    await models.Order.updateOne({ _id: r.body.order.id }, { $set: { 'transport.vehicle': 'نص نقل' } });
    const c = await ctx.supplier2.post(`/api/orders/${r.body.order.id}/confirm`, { expectedDelivery: new Date(Date.now() + 86400000).toISOString() });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    return r.body.order.id;
  };

  // 1) Open to everyone
  const id = await newOrder();
  let res = await ctx.supplier2.get(`/api/orders/${id}`);
  assert.equal(res.body.order.dispatch.state, 'open');
  res = await d1.get('/api/driver/orders?view=available');
  assert.ok(res.body.orders.some((o) => o.id === id));
  const seen = res.body.orders.find((o) => o.id === id);
  assert.equal(seen.deliveryPin, null, 'no PIN before accepting');
  assert.equal(seen.pickup.phone, undefined, 'no phones before accepting');
  res = await d2.get(`/api/driver/orders/${id}`);
  assert.equal(res.status, 200);
  // Drivers cannot open the normal order endpoint
  res = await d1.get(`/api/orders/${id}`);
  assert.equal(res.status, 403);

  res = await d1.post(`/api/driver/orders/${id}/accept`, {});
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.order.mine, true);
  assert.match(res.body.order.deliveryPin, /^\d{4}$/);
  res = await d2.post(`/api/driver/orders/${id}/accept`, {});
  assert.equal(res.status, 409, 'second driver cannot take it');
  res = await ctx.supplier2.post(`/api/orders/${id}/dispatch`, { driverId: d2.id });
  assert.equal(res.status, 409, 'supplier cannot swap a driver who accepted');
  res = await d2.get(`/api/driver/orders/${id}`);
  assert.equal(res.status, 404);
  res = await ctx.contractor.get(`/api/orders/${id}`);
  assert.equal(res.body.order.dispatch.driver.name, 'سواق one');
  assert.equal(res.body.order.status, 'confirmed', 'order statuses untouched');

  res = await d1.post(`/api/driver/orders/${id}/pickup`, {});
  assert.equal(res.status, 200);
  res = await d1.post(`/api/driver/orders/${id}/withdraw`, {});
  assert.equal(res.status, 409, 'no withdrawing after loading');
  res = await ctx.supplier2.post(`/api/orders/${id}/dispatch`, { driverId: d2.id });
  assert.equal(res.status, 409, 'supplier cannot swap a driver who already loaded');

  // Rating only after delivery, once per party
  res = await ctx.contractor.post(`/api/orders/${id}/driver-rating`, { score: 5 });
  assert.equal(res.status, 409);
  await models.Order.updateOne({ _id: id }, { $set: { status: 'completed', deliveredAt: new Date() } });
  res = await ctx.contractor.post(`/api/orders/${id}/driver-rating`, { score: 5, comment: 'محترم' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  res = await ctx.supplier2.post(`/api/orders/${id}/driver-rating`, { score: 4 });
  assert.equal(res.status, 200);
  res = await ctx.contractor.post(`/api/orders/${id}/driver-rating`, { score: 1 });
  assert.equal(res.status, 409);
  const driverDoc = await models.User.findById(d1.id);
  assert.equal(driverDoc.driverRating.score, 4.5);
  assert.equal(driverDoc.driverRating.count, 2);

  // 2) Supplier sends the next order to one driver; only that driver sees it
  const id2 = await newOrder();
  res = await ctx.supplier2.get(`/api/orders/${id2}/drivers`);
  assert.equal(res.status, 200);
  assert.ok(res.body.drivers.length >= 2);
  res = await ctx.supplier2.post(`/api/orders/${id2}/dispatch`, { driverId: d2.id });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  res = await d1.get('/api/driver/orders?view=available');
  assert.ok(!res.body.orders.some((o) => o.id === id2), 'other drivers do not see a requested order');
  res = await d2.get('/api/driver/orders?view=available');
  assert.ok(res.body.orders.find((o) => o.id === id2).requestedToMe);
  // Declining sends it back to every driver (except the one who declined)
  res = await d2.post(`/api/driver/orders/${id2}/decline`, { reason: 'العربية في الصيانة' });
  assert.equal(res.status, 200);
  res = await d1.get('/api/driver/orders?view=available');
  assert.ok(res.body.orders.some((o) => o.id === id2));
  res = await d2.get('/api/driver/orders?view=available');
  assert.ok(!res.body.orders.some((o) => o.id === id2));
  res = await ctx.supplier2.get('/api/notifications');
  assert.ok(res.body.notifications.some((n) => n.message.includes('اعتذر')));

  // Other suppliers cannot dispatch someone else's order; admins can
  res = await ctx.supplier.post(`/api/orders/${id2}/dispatch`, { driverId: d1.id });
  assert.equal(res.status, 403);
  res = await ctx.admin.post(`/api/orders/${id2}/dispatch`, { driverId: d1.id });
  assert.equal(res.status, 200);

  // Admin adds a driver: active at once, password chosen through a link
  res = await ctx.admin.post('/api/admin/drivers', { name: 'سواق الإدارة', phone: '01066666666', email: `admin-driver-${unique}@wasla.test`, vehicleType: 'تريلا' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.user.status, 'approved');
  assert.match(res.body.setPasswordUrl, /reset-password\?token=/);
});

test('growth: public prices, invite links and the founding-supplier badge', async () => {
  // Public prices need no sign-in and never name a supplier
  const guest = await createClient(app);
  let res = await guest.get('/api/public/prices');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.categories));
  assert.ok(!JSON.stringify(res.body).includes(supplierData.company), 'no supplier names');
  res.body.categories.forEach((c) => c.items.forEach((i) => assert.ok(i.suppliers >= 2 && i.min <= i.avg && i.avg <= i.max)));

  // Invite: the code links the new account to whoever shared it
  res = await ctx.contractor.get('/api/auth/invite');
  assert.equal(res.status, 200);
  const { code } = res.body;
  assert.match(code, /^[A-Z2-9]{6}$/);
  res = await guest.get(`/api/public/invite/${code}`);
  assert.deepEqual([res.body.valid, res.body.name], [true, contractorData.company]);
  const invited = await createClient(app);
  res = await invited.post('/api/auth/register', { ...contractorData, email: `invited-${unique}@wasla.test`, ref: code.toLowerCase() });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const invitedDoc = await models.User.findOne({ email: `invited-${unique}@wasla.test` });
  assert.equal(String(invitedDoc.invitedBy), String((await models.User.findOne({ email: contractorData.email }))._id));
  res = await ctx.contractor.get('/api/auth/invite');
  assert.equal(res.body.code, code, 'same code every time');
  assert.equal(res.body.invited, 1);
  // Unknown codes are ignored, not an error
  res = await (await createClient(app)).post('/api/auth/register', { ...contractorData, email: `noref-${unique}@wasla.test`, ref: 'ZZZZZZ' });
  assert.equal(res.status, 201);

  // Founder badge: admin only, suppliers only, shown on offers
  const supplierDoc = await models.User.findOne({ email: supplierData.email });
  res = await ctx.contractor.patch(`/api/admin/users/${supplierDoc._id}/founder`, { founder: true });
  assert.equal(res.status, 403);
  res = await ctx.admin.patch(`/api/admin/users/${invitedDoc._id}/founder`, { founder: true });
  assert.equal(res.status, 404, 'contractors cannot be founders');
  res = await ctx.admin.patch(`/api/admin/users/${supplierDoc._id}/founder`, { founder: true });
  assert.equal(res.status, 200);
  res = await ctx.contractor.get('/api/offers');
  const own = res.body.offers.filter((o) => o.supplier.id === String(supplierDoc._id));
  assert.ok(own.length && own.every((o) => o.supplier.founder === true));
});

test('whatsapp ordering: number setting, drafts, staff accounts, orders entered for a contractor', async () => {
  const guest = await createClient(app);
  // No number yet: the site hides the button
  let res = await guest.get('/api/public/whatsapp');
  assert.equal(res.status, 200);
  res = await ctx.contractor.put('/api/admin/settings/whatsapp', { number: '01012345678' });
  assert.equal(res.status, 403);
  res = await ctx.admin.put('/api/admin/settings/whatsapp', { number: '0101 234 5678' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.number, '201012345678');
  res = await ctx.admin.put('/api/admin/settings/whatsapp', { number: '123' });
  assert.equal(res.status, 400);
  res = await guest.get('/api/public/whatsapp');
  assert.equal(res.body.number, '201012345678');

  // Anyone can leave a draft; the code is what goes in the WhatsApp message
  const offer = await models.Offer.findOne({ status: 'approved', active: true }).populate('supplier masterItem').lean();
  assert.ok(offer, 'an approved offer exists from earlier tests');
  res = await guest.post('/api/public/wa-drafts', {
    source: 'calculator',
    lines: [
      { name: offer.masterItem.name, quantity: 3, unit: offer.unit, offerId: offer._id.toString() },
      { name: 'حاجة مش في الكتالوج خالص', quantity: 2 }
    ],
    location: { lat: 30.05, lng: 31.3 },
    address: 'مدينة نصر'
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const { code } = res.body;
  assert.match(code, /^WS-[A-Z2-9]{5}$/);

  // Only the team opens drafts
  res = await ctx.contractor.get(`/api/assist/drafts/${code}`);
  assert.equal(res.status, 403);
  res = await ctx.admin.get(`/api/assist/drafts/${code.toLowerCase()}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.draft.lines[0].offerId, offer._id.toString());
  assert.equal(res.body.draft.lines[0].masterItem.id, offer.masterItem._id.toString());
  assert.deepEqual(res.body.draft.location, { lat: 30.05, lng: 31.3 });

  // Admin adds a staff member; staff sign in through the set-password link
  res = await ctx.admin.post('/api/admin/staff', { name: 'موظفة واتساب', phone: '01077777777', email: `staff-${unique}@wasla.test` });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.user.role, 'staff');
  const token = new URL(res.body.setPasswordUrl).searchParams.get('token');
  const staff = await createClient(app);
  res = await staff.post('/api/auth/reset-password', { token, password: 'Staff12345' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  res = await staff.post('/api/auth/login', { email: `staff-${unique}@wasla.test`, password: 'Staff12345' });
  assert.equal(res.status, 200);
  res = await staff.get('/api/admin/stats');
  assert.equal(res.status, 403, 'staff do not get the admin panel');

  // Staff find the contractor, or add a new one (active, password by link)
  res = await staff.get(`/api/assist/contractors?q=${encodeURIComponent(contractorData.phone.slice(-6))}`);
  assert.ok(res.body.contractors.some((c) => c.id === ctx.contractorId));
  res = await staff.post('/api/assist/contractors', { name: 'مقاول من واتساب', phone: '01088888888', email: `wa-contractor-${unique}@wasla.test` });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.contractor.status, 'approved');
  assert.match(res.body.setPasswordUrl, /reset-password\?token=/);

  // Staff place the order in the contractor's account; it waits for the supplier as usual
  res = await staff.post('/api/assist/orders', {
    contractorId: ctx.contractorId,
    items: [{ offerId: offer._id.toString(), quantity: 3 }],
    deliveryLocation: { lat: 30.05, lng: 31.3 },
    deliveryAddress: 'مدينة نصر',
    draftCode: code
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.orders.length, 1);
  const placed = res.body.orders[0];
  assert.equal(placed.status, 'pending');
  assert.equal(placed.createdVia, 'whatsapp');
  assert.equal(placed.contractor.id, ctx.contractorId);

  // The contractor sees it in their account, marked, and was notified
  res = await ctx.contractor.get(`/api/orders/${placed.id}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.order.createdVia, 'whatsapp');
  res = await ctx.contractor.get('/api/notifications');
  assert.ok(res.body.notifications.some((n) => n.message.includes('واتساب')));

  // Staff follow their WhatsApp orders only
  res = await staff.get('/api/assist/orders');
  assert.ok(res.body.orders.some((o) => o.id === placed.id));
  res = await staff.get(`/api/orders/${placed.id}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.order.deliveryPin, null, 'staff never see the delivery code');
  const appOrder = await models.Order.findOne({ createdVia: { $ne: 'whatsapp' } }).select('_id').lean();
  res = await staff.get(`/api/orders/${appOrder._id}`);
  assert.equal(res.status, 403);

  // The draft remembers it was used
  res = await staff.get(`/api/assist/drafts/${code}`);
  assert.ok(res.body.draft.usedAt);
  assert.deepEqual(res.body.draft.orderIds, [placed.id]);

  // Contractors cannot use the team endpoints
  res = await ctx.contractor.post('/api/assist/orders', { contractorId: ctx.contractorId, items: [{ offerId: offer._id.toString(), quantity: 1 }], deliveryLocation: { lat: 30, lng: 31 } });
  assert.equal(res.status, 403);
});

test('transport is priced by Wasla per order and shown before ordering', async () => {
  const location = { lat: 30.06, lng: 31.24 };
  let res = await ctx.contractor.post('/api/transport/quote', { items: [{ offerId: ctx.offerId, quantity: 2 }], location });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const quote = res.body.quotes[0];
  assert.ok(quote.amount > 0, 'a price');
  assert.ok(quote.vehicle && quote.trips >= 1);
  res = await ctx.contractor.post('/api/orders', { deliveryLocation: location, deliveryAddress: 'التجمع', offerId: ctx.offerId, quantity: 2 });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.order.transport.by, 'wasla');
  assert.equal(res.body.order.transport.amount, quote.amount, 'same price as the quote');
  res = await ctx.supplier.get('/api/admin/transport-rates');
  assert.equal(res.status, 403, 'only the admin edits the rates');
  res = await ctx.admin.get('/api/admin/transport-rates');
  assert.equal(res.status, 200);
  assert.ok(res.body.rates.vehicles.length >= 1);
});

test('supplier warehouses: offers leave from a warehouse, orders load there', async () => {
  let res = await ctx.supplier.get('/api/auth/me');
  assert.ok(res.body.user.warehouses.length >= 1, 'first warehouse made from his place');
  res = await ctx.supplier.post('/api/auth/warehouses', { name: 'مخزن العبور', address: 'العبور', location: { lat: 30.2, lng: 31.47 } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const w = res.body.user.warehouses.find((x) => x.name === 'مخزن العبور');
  assert.ok(w);
  res = await ctx.contractor.post('/api/auth/warehouses', { name: 'x', location: { lat: 30, lng: 31 } });
  assert.equal(res.status, 403, 'contractors have no warehouses');
  res = await ctx.supplier.patch(`/api/offers/${ctx.offerId}/warehouse`, { warehouseId: w.id });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  res = await ctx.supplier.delete(`/api/auth/warehouses/${w.id}`);
  assert.equal(res.status, 409, 'a warehouse with offers cannot be removed');
  const site = { lat: 30.21, lng: 31.48 };
  res = await ctx.contractor.post('/api/orders', { deliveryLocation: site, deliveryAddress: 'العبور', offerId: ctx.offerId, quantity: 1 });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.order.pickupName, 'مخزن العبور');
  assert.ok(res.body.order.transport.distanceKm < 5, 'distance from the chosen warehouse');
});
