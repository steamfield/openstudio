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

/** The QA server's port. Set STUDIO_TEST_PORT so parallel runs never share one. */
const port = Number(process.env.STUDIO_TEST_PORT || 6008);
const portDir = process.env.STUDIO_TEST_PORT ? `-${port}` : '';
const origin = `http://127.0.0.1:${port}${process.env.STUDIO_TEST_BASE_PATH || '/'}`;

/**
 * The docs site is built and served beside the editor only with DOCS_DRIFT_CAPTURES=1.
 * Drift captures read its origin from STUDIO_SITE_ORIGIN.
 */
const sitePort = port + 1000;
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
# Vite's chunk hashes depend on cwd; match bun run build.
(
  cd apps/web
  bunx vite build --outDir "$STUDIO_TEST_DIST"
  node ../../packages/embed/scripts/build-embed.mjs "$STUDIO_TEST_DIST/embed"
)
node scripts/serve-dist.mjs`,
          env: {
            STUDIO_CSP_SCRIPT_SRC: process.env.STUDIO_TEST_BASE_PATH ? origin : "'self'",
          },
          url: origin,
          reuseExistingServer: false,
          gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
          timeout: 120_000,
        },
      ],
} satisfies Config<ProjectOptions, PlaywrightWorkerOptions>;
