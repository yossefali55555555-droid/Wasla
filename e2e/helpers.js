import { expect } from '@playwright/test';

// 1×1 PNG used as the delivery photo in tests.
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

/** Context options that mirror the current Playwright project (viewport, touch, GPS…). */
export function contextOptionsFor(testInfo, baseURL) {
  const use = testInfo.project.use;
  return {
    baseURL,
    viewport: use.viewport,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
    userAgent: use.userAgent,
    deviceScaleFactor: use.deviceScaleFactor,
    locale: 'ar-EG',
    timezoneId: 'Africa/Cairo',
    geolocation: { latitude: 30.0626, longitude: 31.2497 },
    permissions: ['geolocation']
  };
}

export async function login(page, email, password) {
  await page.goto('/login');
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByTestId('login-submit').click();
}

/** Opens the mobile menu when the desktop nav is hidden. */
export async function expectNoHorizontalOverflow(page, label = '') {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  expect(scrollWidth, `horizontal overflow on ${label}`).toBeLessThanOrEqual(innerWidth + 1);
}

/**
 * Draws a signature on the canvas. On touch devices it dispatches real
 * PointerEvents with pointerType "touch"; otherwise it uses the mouse.
 */
export async function drawSignature(page, { touch = false } = {}) {
  const canvas = page.getByTestId('signature-pad').locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('signature canvas not visible');

  const points = [];
  for (let i = 0; i <= 24; i += 1) {
    const t = i / 24;
    points.push({
      x: box.x + box.width * (0.1 + 0.8 * t),
      y: box.y + box.height * (0.5 + 0.3 * Math.sin(t * Math.PI * 3))
    });
  }

  if (touch) {
    await canvas.evaluate((el, pts) => {
      const fire = (type, p) =>
        el.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
            clientX: p.x,
            clientY: p.y,
            pressure: 0.6,
            buttons: 1
          })
        );
      fire('pointerdown', pts[0]);
      pts.slice(1).forEach((p) => fire('pointermove', p));
      fire('pointerup', pts[pts.length - 1]);
    }, points);
  } else {
    await page.mouse.move(points[0].x, points[0].y);
    await page.mouse.down();
    for (const p of points.slice(1)) await page.mouse.move(p.x, p.y, { steps: 2 });
    await page.mouse.up();
  }
}
