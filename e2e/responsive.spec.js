// Layout checks at 375 / 390 / 768 / 1440 px.
import { test, expect } from '@playwright/test';
import { E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } from './constants.js';
import { contextOptionsFor, login, expectNoHorizontalOverflow } from './helpers.js';

const WIDTHS = [375, 390, 768, 1440];

for (const width of WIDTHS) {
  test(`layout at ${width}px: no overflow, header, forms, maps, modals, tables, touch targets`, async ({ browser, baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-390' && width < 768, 'small widths run in the mobile project');
    test.skip(testInfo.project.name === 'mobile-390' && width >= 768, 'large widths run in the desktop project');

    const context = await browser.newContext({ ...contextOptionsFor(testInfo, baseURL), viewport: { width, height: 860 } });
    const page = await context.newPage();

    // Public pages
    for (const path of ['/', '/login', '/register']) {
      await page.goto(path);
      await expect(page.locator('.site-header')).toBeVisible();
      await expectNoHorizontalOverflow(page, `${path} @${width}`);
    }

    // Supplier registration shows the map and stays within the viewport
    await page.goto('/register');
    await page.locator('label.role-option', { hasText: 'ببيع مواد بناء' }).click();
    const map = page.locator('.map-canvas');
    await expect(map).toBeVisible();
    const mapBox = await map.boundingBox();
    expect(mapBox.width).toBeLessThanOrEqual(width);
    await expectNoHorizontalOverflow(page, `register supplier @${width}`);

    // Sticky header stays at the top after scrolling
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(150);
    const headerBox = await page.locator('.site-header').boundingBox();
    expect(Math.round(headerBox.y)).toBeLessThanOrEqual(1);

    // Every visible button / input is touch friendly (≥ 40px)
    const smallTargets = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.btn, .icon-btn, .input, .select, .stepper button'))
        .filter((el) => el.offsetParent !== null)
        .map((el) => el.getBoundingClientRect().height)
        .filter((h) => h > 0 && h < 39.5)
    );
    expect(smallTargets, 'touch targets smaller than 40px').toEqual([]);

    // Admin pages: tables scroll inside their wrapper, page does not overflow
    await login(page, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD);
    await expect(page).toHaveURL(/\/admin$/);
    for (const path of ['/admin', '/admin/accounts', '/admin/offers', '/admin/orders', '/admin/catalog']) {
      await page.goto(path);
      await expect(page.locator('.tabs')).toBeVisible();
      await expectNoHorizontalOverflow(page, `${path} @${width}`);
    }

    // The catalog table is wrapped in an overflow-x: auto container
    await page.goto('/admin/catalog');
    const wrap = page.locator('.table-wrap').last();
    await expect(wrap).toBeVisible();
    expect(await wrap.evaluate((el) => getComputedStyle(el).overflowX)).toBe('auto');
    if (width < 600) {
      expect(await wrap.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    }

    // Modals are nearly full-screen on phones and closable
    await page.getByTestId('catalog-table').getByRole('button', { name: 'امسح' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const dialogBox = await dialog.boundingBox();
    if (width < 640) {
      expect(dialogBox.width).toBeGreaterThanOrEqual(width * 0.95);
    } else {
      expect(dialogBox.width).toBeLessThanOrEqual(900);
    }
    await dialog.getByRole('button', { name: 'لأ، رجوع' }).click();
    await expect(dialog).toHaveCount(0);

    // Header navigation works (mobile menu on small screens)
    if (width < 1024) {
      await page.getByTestId('mobile-menu-button').click();
      await expect(page.locator('#mobile-nav')).toBeVisible();
      await page.locator('#mobile-nav').getByRole('link', { name: 'الكتالوج' }).click();
      await expect(page).toHaveURL(/\/admin\/catalog$/);
    } else {
      await page.locator('.main-nav').getByRole('link', { name: 'الكتالوج' }).click();
      await expect(page).toHaveURL(/\/admin\/catalog$/);
    }

    // Dark mode toggle persists and applies before first paint on reload
    await page.getByTestId('theme-toggle').click();
    const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe(theme);
    expect(await page.evaluate(() => localStorage.getItem('wasla-theme'))).toBe(theme);

    await context.close();
  });
}
