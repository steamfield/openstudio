/**
 * Runs e2e/routes.spec.ts against the deploy folder `bun run build:deploy` assembles, served
 * by `wrangler dev` from the repository's own wrangler.jsonc, so the Workers rules under test
 * (`_headers`, `_redirects`, the 404 page, trailing slashes) are the ones production runs.
 *
 * The editor's script policy names `https://studio.steamfield.io/app/`, so the browser loads
 * that exact origin: wrangler serves HTTPS on a local port with its own certificate, and
 * Chromium resolves studio.steamfield.io to that port. Nothing reaches the real host.
 * Run from apps/site: `bunx playwright test -c playwright.routes.config.ts`.
 */
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

const port = Number(process.env.PORT_ROUTES ?? 8788);
const repoRoot = resolve(import.meta.dirname, '../..');
const assembled = join(repoRoot, 'apps/site/dist/app/index.html');

if (!existsSync(assembled)) {
  throw new Error(
    `${assembled} does not exist: the routes spec runs on the assembled deploy folder. Run bun run build:deploy from the repository root first.`,
  );
}

/**
 * wrangler's local state, kept out of the checkout and removed when the server exits. A fixed
 * name per port, since every Playwright process loads this file and only the server removes it.
 */
const stateDir = join(tmpdir(), `openstudio-routes-wrangler-${port}`);

export default defineConfig({
  testDir: './e2e',
  testMatch: 'routes.spec.ts',
  outputDir: './test-results/routes',
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: 'https://studio.steamfield.io',
    browserName: 'chromium',
    viewport: { width: 1280, height: 800 },
    ignoreHTTPSErrors: true,
    launchOptions: {
      args: [
        `--host-resolver-rules=MAP studio.steamfield.io:443 127.0.0.1:${port}`,
        // wrangler's self-signed certificate. Without the flag Chromium still probes it first and
        // wrangler logs every refused handshake as an error.
        '--ignore-certificate-errors',
      ],
    },
    trace: 'retain-on-failure',
  },
  webServer: {
    // The version the OpenChart site deploys with; wrangler is not a workspace dependency.
    command: `trap 'rm -rf "${stateDir}"' EXIT
bunx wrangler@4.166.0 dev --local-protocol https --ip 127.0.0.1 --port ${port} --persist-to "${stateDir}" --show-interactive-dev-session=false`,
    cwd: repoRoot,
    url: `https://127.0.0.1:${port}/`,
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    timeout: 120_000,
  },
});
