/** Runs browser boundary checks against static builds and local-mode sessions. */
import type {
  Config,
  PlaywrightTestOptions,
  PlaywrightWorkerOptions,
  TestFixture,
} from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { localBaseURL } from './e2e/support/local';

// Playwright accepts option fixture functions in project use overrides. Its default config
// type describes only literal option values, so describe the baseURL fixture explicitly.
type ProjectOptions = Omit<PlaywrightTestOptions, 'baseURL'> & {
  baseURL: string | TestFixture<string | undefined, {}>;
};

/**
 * The QA server listens on a port the OS picks and prints it; `webServer.wait` below puts it in
 * STUDIO_TEST_PORT, where each worker finds it when it loads this file. So runs on one machine
 * never share a port. STUDIO_TEST_PORT set by the caller pins one.
 */
const origin = `http://127.0.0.1:${process.env.STUDIO_TEST_PORT || 0}${process.env.STUDIO_TEST_BASE_PATH || '/'}`;

/**
 * Names this process's report and trace folders. Shards and browsers that run side by side in
 * one checkout each need their own, because Playwright empties the folder when it starts.
 */
const runName = process.env.STUDIO_TEST_RUN_NAME ? `-${process.env.STUDIO_TEST_RUN_NAME}` : '';

/**
 * The docs site is built and served beside the editor only with DOCS_DRIFT_CAPTURES=1.
 * Drift captures read its origin from STUDIO_SITE_ORIGIN.
 */
const sitePort = Number(process.env.STUDIO_SITE_PORT || 7008);
const driftCaptures = process.env.DOCS_DRIFT_CAPTURES === '1';
if (driftCaptures) process.env.STUDIO_SITE_ORIGIN = `http://127.0.0.1:${sitePort}`;

const requestedProjects = process.argv.flatMap((arg, index, args) =>
  arg === '--project' ? [args[index + 1]] : arg.startsWith('--project=') ? [arg.slice(10)] : [],
);
const localOnly =
  requestedProjects.length > 0 && requestedProjects.every((name) => name === 'local-desktop');

/**
 * The static build the QA server serves. Created here, before workers start, so specs that
 * compare against the served files read the same folder; the web server removes a folder it
 * was given through STUDIO_TEST_DIST_OWNED when it exits.
 */
if (!localOnly && !process.env.STUDIO_TEST_DIST) {
  const runFolder = mkdtempSync(path.join(tmpdir(), 'openstudio-static-assets.'));
  process.env.STUDIO_TEST_DIST = path.join(runFolder, 'web');
  process.env.STUDIO_TEST_DIST_OWNED = runFolder;
}

/** Exercises static artifacts in Chromium, CSP inheritance in WebKit, and chart links in all three engines. @throws Never. */
export default {
  testDir: './e2e',
  globalSetup:
    requestedProjects.length === 0 || requestedProjects.includes('local-desktop')
      ? './e2e/support/local-assets.ts'
      : undefined,
  outputDir: `./test-results${runName}`,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: [['list'], ['html', { outputFolder: `playwright-report${runName}`, open: 'never' }]],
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
      testIgnore: [
        '**/local-mode.spec.ts',
        '**/accounts.spec.ts',
        '**/account-pages.spec.ts',
        '**/account-menu.spec.ts',
        '**/open-link-sign-in.spec.ts',
        ...(process.env.DOCS_CAPTURES ? [] : ['**/docs-captures.spec.ts']),
      ],
      use: { browserName: 'chromium', viewport: { width: 1280, height: 900 } },
    },
    {
      name: 'studio-webkit',
      testMatch: '**/{assistant-csp,open-link}.spec.ts',
      use: { browserName: 'webkit', viewport: { width: 1280, height: 900 } },
    },
    {
      name: 'studio-firefox',
      testMatch: '**/open-link.spec.ts',
      use: { browserName: 'firefox', viewport: { width: 1280, height: 900 } },
    },
    {
      name: 'local-desktop',
      testMatch:
        '**/{accounts,account-pages,account-menu,open-link-sign-in,local-mode,studio,backup,two-tabs}.spec.ts',
      grep: /@local-store|^(?!.*studio\.spec\.ts)/,
      // Library covers IndexedDB migration/storage; embed covers the static embed files,
      // served identically in local mode.
      testIgnore: ['**/library.spec.ts', '**/embed.spec.ts'],
      use: {
        baseURL: localBaseURL,
        browserName: 'chromium',
        viewport: { width: 1280, height: 900 },
      },
    },
  ],
  // Local globalSetup builds run-owned assets; it needs no static listener, even under a base path.
  webServer: localOnly
    ? undefined
    : [
        ...(driftCaptures
          ? [
              {
                // Astro builds in about ten seconds; preview serves dist/ the way a static host does.
                command: `cd apps/site && bunx --no-install astro build && bunx --no-install astro preview --host 127.0.0.1 --port ${sitePort} --ignore-lock`,
                url: process.env.STUDIO_SITE_ORIGIN,
                reuseExistingServer: false,
                gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5_000 },
                timeout: 120_000,
              },
            ]
          : []),
        {
          command: `set -eu
if [ -n "\${STUDIO_TEST_DIST_OWNED:-}" ]; then
  trap 'rm -rf "$STUDIO_TEST_DIST_OWNED"' EXIT
  trap 'exit 0' INT TERM
fi
# The server takes its port first and builds then: the policy of a nested build names the port.
# Vite's chunk hashes depend on cwd; match bun run build.
# Each run builds into its own folder, so shards may build at once: bypass Vite's lock on that.
node scripts/serve-dist.mjs '
  cd apps/web
  bunx vite build --bypass-lock --outDir "$STUDIO_TEST_DIST"
  node ../../packages/embed/scripts/build-embed.mjs "$STUDIO_TEST_DIST/embed"
'`,
          wait: { stdout: /Studio QA: http:\/\/127\.0\.0\.1:(?<studio_test_port>\d+)\// },
          reuseExistingServer: false,
          gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
          timeout: 120_000,
        },
      ],
} satisfies Config<ProjectOptions, PlaywrightWorkerOptions>;
