import { defineConfig } from '@playwright/test';

/** The QA server's port. Set STUDIO_TEST_PORT so parallel runs never share one. */
const port = Number(process.env.STUDIO_TEST_PORT || 6008);
const portDir = process.env.STUDIO_TEST_PORT ? `-${port}` : '';
const origin = `http://127.0.0.1:${port}${process.env.STUDIO_TEST_BASE_PATH || '/'}`;

/** Exercise the deployable artifact, including WebKit and a throttled phone. */
export default defineConfig({
  testDir: './e2e',
  outputDir: `./test-results${portDir}`,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: [['list'], ['html', { outputFolder: `playwright-report${portDir}`, open: 'never' }]],
  use: {
    baseURL: origin,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    deviceScaleFactor: 1,
  },
  projects: [
    {
      name: 'studio-desktop',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 900 } },
    },
    {
      name: 'studio-phone',
      use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, hasTouch: true },
      metadata: { cpuThrottle: 4 },
    },
    {
      name: 'studio-narrow',
      testMatch: ['**/shell.spec.ts', '**/phone.spec.ts'],
      grep: /(?:every step fits without horizontal overflow|the chart fits inside the viewport above the collapsed sheet|no tab and not Publish overflow the sheet sideways at the narrowest width)$/,
      use: { browserName: 'chromium', viewport: { width: 320, height: 740 }, hasTouch: true },
    },
    {
      name: 'studio-webkit',
      use: { browserName: 'webkit', viewport: { width: 390, height: 844 }, hasTouch: true },
    },
  ],
  webServer: {
    command: 'bun run build && node scripts/serve-dist.mjs',
    url: origin,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
