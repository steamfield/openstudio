import { defineConfig, devices, type Project } from '@playwright/test';

// The preview listens on a port the OS picks; `webServer.wait` puts it in PORT_E2E, where each
// worker finds it when it loads this file. PORT_E2E set by the caller pins one.
const baseURL = `http://127.0.0.1:${process.env.PORT_E2E ?? 0}`;
const testDir = './e2e';

const projects: Project[] = [
  { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } } },
  { name: 'mobile', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
];

export default defineConfig({
  testDir,
  // Runs on the assembled deploy folder under wrangler dev (playwright.routes.config.ts).
  testIgnore: ['routes.spec.ts', 'routes-forwarding.spec.ts'],
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL, trace: 'retain-on-failure' },
  projects,
  webServer: {
    // Serves dist/ the way a static host does. `bun run e2e` builds first when
    // dist/index.html is missing.
    command: `bunx --no-install astro preview --host 127.0.0.1 --port ${process.env.PORT_E2E ?? 0} --ignore-lock`,
    wait: { stdout: /http:\/\/127\.0\.0\.1:(?<port_e2e>\d+)/ },
    reuseExistingServer: false,
  },
});
