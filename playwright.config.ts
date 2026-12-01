import { defineConfig } from '@playwright/test';

/** The QA server's port. Set STUDIO_TEST_PORT so parallel runs never share one. */
const port = Number(process.env.STUDIO_TEST_PORT || 6008);
const portDir = process.env.STUDIO_TEST_PORT ? `-${port}` : '';
const origin = `http://127.0.0.1:${port}${process.env.STUDIO_TEST_BASE_PATH || '/'}`;

const requestedProjects = process.argv.flatMap((arg, index, args) =>
  arg === '--project' ? [args[index + 1]] : arg.startsWith('--project=') ? [arg.slice(10)] : [],
);
const localOnly = requestedProjects.length > 0 && requestedProjects.every((name) => name === 'local-desktop');

/** Exercise the deployable artifact in desktop Chromium. @throws Never. */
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
      testIgnore: '**/local-mode.spec.ts',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 900 } },
    },
    {
      name: 'local-desktop',
      testMatch: '**/local-mode.spec.ts',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 900 } },
    },
  ],
  // The local fixture builds assets itself; it needs no static listener, even under a base path.
  webServer: localOnly ? undefined : {
    command: 'bun run build && node scripts/serve-dist.mjs',
    url: origin,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
