/** Runs browser boundary checks against static builds and local-mode sessions. */
import type {
  Config,
  PlaywrightTestOptions,
  PlaywrightWorkerOptions,
  TestFixture,
} from '@playwright/test';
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

const requestedProjects = process.argv.flatMap((arg, index, args) =>
  arg === '--project' ? [args[index + 1]] : arg.startsWith('--project=') ? [arg.slice(10)] : [],
);
const localOnly =
  requestedProjects.length > 0 && requestedProjects.every((name) => name === 'local-desktop');

/** Exercises static artifacts in Chromium and CSP inheritance in WebKit. @throws Never. */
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
      testIgnore: '**/local-mode.spec.ts',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 900 } },
    },
    {
      name: 'studio-webkit',
      testMatch: '**/assistant-csp.spec.ts',
      use: { browserName: 'webkit', viewport: { width: 1280, height: 900 } },
    },
    {
      name: 'local-desktop',
      testMatch:
        '**/{local-mode,studio,shell,project-format,backup,xlsx-upload,two-tabs,table-export}.spec.ts',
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
    : {
        command: `set -eu
if [ -z "\${STUDIO_TEST_DIST:-}" ]; then
  run_folder="$(mktemp -d "\${TMPDIR:-/tmp}/openstudio-static-assets.XXXXXX")"
  export STUDIO_TEST_DIST="$run_folder/web"
  trap 'rm -rf "$run_folder"' EXIT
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
} satisfies Config<ProjectOptions, PlaywrightWorkerOptions>;
