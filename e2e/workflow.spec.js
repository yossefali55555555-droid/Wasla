// Full Wasla business workflow, run once per project (desktop 1440 and mobile 390).
import { test, expect } from '@playwright/test';
import { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } from './constants.js';
import { TINY_PNG, contextOptionsFor, login, drawSignature, expectNoHorizontalOverflow } from './helpers.js';

test.describe.configure({ mode: 'serial' });

test('register → approve → offer → order → confirm → shortage delivery → admin review', async ({ browser, baseURL }, testInfo) => {
  const tag = `${testInfo.project.name}-${Date.now().toString(36)}`;
  const isTouch = Boolean(testInfo.project.use.hasTouch);
  const options = contextOptionsFor(testInfo, baseURL);

  const contractor = {
    name: 'أحمد المقاول',
    company: `مقاولات ${tag}`,
    phone: '01011112222',
    email: `contractor-${tag}@wasla.e2e`,
    password: 'Contractor123'
  };
  const supplier = {
    name: 'محمود المورد',
    company: `مخازن ${tag}`,
    phone: '01033334444',
    email: `supplier-${tag}@wasla.e2e`,
    password: 'Supplier123',
    payment: '01033334444'
  };

  const cCtx = await browser.newContext(options);
  const sCtx = await browser.newContext(options);
  const aCtx = await browser.newContext(options);
  const c = await cCtx.newPage();
  const s = await sCtx.newPage();
  const a = await aCtx.newPage();

  // 1. Register a contractor
  await c.goto('/register');
  await c.locator('#reg-name').fill(contractor.name);
  await c.locator('#reg-company').fill(contractor.company);
  await c.locator('#reg-phone').fill(contractor.phone);
  await c.locator('#reg-email').fill(contractor.email);
  await c.locator('#reg-password').fill(contractor.password);
  await c.locator('#reg-confirm').fill(contractor.password);
  await c.getByTestId('register-submit').click();
  await expect(c.getByTestId('pending-page')).toBeVisible();
  await expect(c.getByText('حسابك لسه تحت المراجعة، هنبلغك أول ما يتم تفعيله.')).toBeVisible();

  // 2. Register a supplier (map location auto-filled from GPS, payment number)
  await s.goto('/register');
  await s.locator('label.role-option', { hasText: 'ببيع مواد بناء' }).click();
  await expect(s.getByTestId('role-supplier')).toBeChecked();
  await s.locator('#reg-name').fill(supplier.name);
  await s.locator('#reg-company').fill(supplier.company);
  await s.locator('#reg-phone').fill(supplier.phone);
  await s.locator('#reg-email').fill(supplier.email);
  await s.locator('#reg-password').fill(supplier.password);
  await s.locator('#reg-confirm').fill(supplier.password);
  await s.locator('#reg-payment').fill(supplier.payment);
  await expect(s.getByTestId('register-lat')).toHaveValue('30.0626');
  await expect(s.getByTestId('register-lng')).toHaveValue('31.2497');
  await expectNoHorizontalOverflow(s, 'register (supplier)');
  await s.getByTestId('register-submit').click();
  await expect(s.getByTestId('pending-page')).toBeVisible();

  // 3. Admin approves both accounts
  await login(a, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD);
  await expect(a).toHaveURL(/\/admin$/);
  await a.goto('/admin/accounts');
  for (const email of [contractor.email, supplier.email]) {
    const card = a.getByTestId('pending-account').filter({ hasText: email });
    await card.getByTestId('approve-account').click();
    await expect(card).toHaveCount(0);
  }

  // 4. Supplier creates an offer from the master catalog
  await s.getByRole('button', { name: /اتأكد دلوقتي/ }).click();
  await expect(s).toHaveURL(/\/supplier$/);
  await s.goto('/supplier/offers');
  await s.locator('#offer-category').selectOption({ label: '🚰 سباكة' });
  await expect(s.locator('#offer-item option', { hasText: 'خلاط مياه حراري' })).toHaveCount(1);
  await s.locator('#offer-item').selectOption({ label: 'خلاط مياه حراري' });
  await expect(s.getByTestId('offer-unit')).toHaveValue('قطعة');
  await s.getByTestId('class-A').click();
  await s.locator('#offer-material').fill('نحاس إيطالي');
  await s.locator('#offer-price').fill('1500');
  await s.getByTestId('unit-confirm').check();
  await s.getByTestId('offer-submit').click();
  await expect(s.getByTestId('my-offers-table')).toContainText('خلاط مياه حراري');
  await expect(s.getByTestId('my-offers-table')).toContainText('مستني موافقة الإدارة');

  // Pending offer is not visible to the contractor yet
  await c.getByRole('button', { name: /اتأكد دلوقتي/ }).click();
  await expect(c).toHaveURL(/\/contractor$/);
  await c.goto('/contractor/browse');
  await expect(c.getByTestId('price-analysis')).toBeVisible();
  await expect(c.getByTestId('offer-card').filter({ hasText: supplier.company })).toHaveCount(0);

  // 5. Admin approves the offer
  await a.goto('/admin/offers');
  const pendingOffer = a.getByTestId('pending-offer').filter({ hasText: supplier.company });
  await pendingOffer.getByTestId('approve-offer').click();
  await expect(pendingOffer).toHaveCount(0);

  // 6. Contractor browses, sorts by nearest (GPS auto-filled), and sees distance
  await c.reload();
  const card = c.getByTestId('offer-card').filter({ hasText: supplier.company });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('خلاط مياه حراري');
  await c.getByTestId('open-nearest').click();
  await expect(c.getByTestId('nearest-lat')).toHaveValue('30.0626');
  await c.getByTestId('apply-nearest').click();
  await expect(card.getByTestId('offer-distance')).toContainText('كم من موقعك');
  await expect(c.getByTestId('price-analysis')).toBeVisible();
  await expectNoHorizontalOverflow(c, 'browse');

  // 7. Contractor places an order (quantity 10, delivery location on the map)
  await card.getByTestId('order-button').click();
  const qty = c.locator('#order-qty');
  await qty.fill('10');
  await qty.blur();
  await expect(c.getByTestId('delivery-lat')).toHaveValue(/\d+\.\d+/);
  await c.getByTestId('place-order-submit').click();
  await expect(c).toHaveURL(/\/orders\/[a-f0-9]{24}$/);
  const orderId = c.url().split('/').pop();

  // 8. Supplier receives a notification
  await s.goto('/supplier');
  await expect(s.getByTestId('notification-count')).toBeVisible();
  await s.getByTestId('notification-bell').click();
  await expect(s.getByRole('menu')).toContainText('طلب جديد');
  await s.keyboard.press('Escape');

  // 9. Supplier confirms with expected delivery date/time (defaults to tomorrow 10:00)
  await s.goto(`/orders/${orderId}`);
  await s.getByTestId('supplier-confirm').click();
  await s.getByTestId('confirm-order-submit').click();
  await expect(s.getByText('متأكد — في الطريق').first()).toBeVisible();
  const pin = (await s.getByTestId('delivery-pin-value').textContent()).trim();
  expect(pin).toMatch(/^\d{4}$/);

  // 10. Contractor now sees the supplier payment information
  await c.goto(`/orders/${orderId}`);
  await expect(c.getByTestId('supplier-payment')).toBeVisible();
  await expect(c.getByTestId('supplier-payment-number')).toHaveText(supplier.payment);

  // 11–15. On-site delivery: driver name, shortage, signature, photo
  await c.getByTestId('open-delivery').click();
  await c.getByTestId('delivery-pin').fill(pin);
  await c.locator('#driver-name').fill('سيد السواق');
  for (let i = 0; i < 3; i += 1) await c.getByTestId('stepper-minus').click();
  await expect(c.getByTestId('stepper-input')).toHaveValue('7');
  await expect(c.getByTestId('shortage-warning')).toBeVisible();
  await drawSignature(c, { touch: isTouch });
  await expect(c.getByText('تم التوقيع ✔')).toBeVisible();
  await c.getByTestId('delivery-photo').setInputFiles({ name: 'goods.png', mimeType: 'image/png', buffer: TINY_PNG });
  await expect(c.getByAltText('معاينة صورة البضاعة')).toBeVisible();
  await c.getByTestId('delivery-submit').click();

  // 16. Backend computed the adjusted invoice (1500 × 7)
  await expect(c.getByTestId('driver-name')).toHaveText('سيد السواق');
  await expect(c.getByTestId('shortage-note')).toBeVisible();
  const orderRes = await c.request.get(`/api/orders/${orderId}`);
  const { order } = await orderRes.json();
  expect(order.status).toBe('completed');
  expect(order.deliveredQuantity).toBe(7);
  expect(order.finalInvoice).toBe(10500);
  expect(order.hasShortage).toBe(true);
  expect(order.driverSignatureId).toBeTruthy();
  expect(order.driverPhotoId).toBeTruthy();
  expect(order.sealed).toBe(true);
  expect(order.deliveryCheck.pinVerified).toBe(true);

  // Signature and photo are served from MongoDB to the parties of the order
  const sig = await c.request.get(`/api/uploads/${order.driverSignatureId}`);
  expect(sig.status()).toBe(200);
  expect(sig.headers()['content-type']).toBe('image/png');
  const anonymous = await browser.newContext({ baseURL });
  const denied = await anonymous.request.get(`/api/uploads/${order.driverSignatureId}`);
  expect(denied.status()).toBe(401);
  await anonymous.close();

  // 17. Supplier receives the final-invoice shortage notification
  const sNotes = await (await s.request.get('/api/notifications?limit=50')).json();
  expect(sNotes.notifications.some((n) => n.message.includes('بعجز') && n.message.includes('الفاتورة النهائية'))).toBe(true);

  // 18. Admins receive the shortage notification
  const aNotes = await (await a.request.get('/api/notifications?limit=50')).json();
  expect(aNotes.notifications.some((n) => n.message.includes('عجز') && n.message.includes(supplier.company))).toBe(true);

  // 19. Admin sees the completed shortage order with all details
  await a.goto('/admin/shortages');
  const row = a.getByTestId('shortage-row').filter({ hasText: supplier.company });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('سيد السواق');
  await expect(row).toContainText(contractor.phone);
  await expect(row).toContainText(supplier.phone);
  const images = row.locator('img');
  await expect(images).toHaveCount(2);
  await expect
    .poll(async () => images.evaluateAll((imgs) => imgs.every((img) => img.complete && img.naturalWidth > 0)))
    .toBe(true);
  await expectNoHorizontalOverflow(a, 'admin shortages');

  await a.goto('/admin');
  await expect(a.getByTestId('shortage-count')).not.toHaveText('0');

  await cCtx.close();
  await sCtx.close();
  await aCtx.close();
});
