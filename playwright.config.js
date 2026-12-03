import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 4300);
const baseURL = process.env.E2E_BASE_URL || `http://localhost:${PORT}`;

// Run `npm run test:e2e` (builds the frontend first). The web server serves the
// built SPA and the API on one origin, like the single Vercel deployment.
export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.js$/,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    locale: 'ar-EG',
    timezoneId: 'Africa/Cairo',
    geolocation: { latitude: 30.0626, longitude: 31.2497 },
    permissions: ['geolocation'],
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [
    {
      name: 'desktop-1440',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }
    },
    {
      name: 'mobile-390',
      use: { ...devices['Pixel 5'], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
    }
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'node backend/tests/e2e-server.js',
        url: `${baseURL}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        stdout: 'pipe',
        stderr: 'pipe'
      }
});
