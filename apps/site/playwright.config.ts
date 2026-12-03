import { defineConfig, devices, type Project } from '@playwright/test';

const port = Number(process.env.PORT_E2E ?? 4322);
const baseURL = `http://127.0.0.1:${port}`;
const testDir = './e2e';

const projects: Project[] = [
  { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } } },
  { name: 'mobile', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
];

export default defineConfig({
  testDir,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL, trace: 'retain-on-failure' },
  projects,
  webServer: {
    // scripts/e2e.mjs builds first when dist/ is missing; this serves it the way a static host does.
    command: `bunx --no-install astro preview --host 127.0.0.1 --port ${port} --ignore-lock`,
    url: baseURL,
    reuseExistingServer: false,
  },
});
