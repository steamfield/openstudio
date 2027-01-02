/**
 * Runs e2e/routes.spec.ts against the deploy folder `bun run build:deploy` assembles, served
 * by `wrangler dev` from the repository's own wrangler.jsonc, so the Workers rules under test
 * (`_headers`, `_redirects`, the 404 page, trailing slashes) are the ones production runs.
 * Build it as production does, with a PostHog key: the spec checks where analytics stays off.
 *
 * The editor's script policy names `https://studio.steamfield.io/app/`, so the browser loads
 * that exact origin: wrangler serves HTTPS on a local port with its own certificate, and
 * Chromium resolves studio.steamfield.io to that port. Nothing reaches the real host.
 * Run from apps/site: `bunx playwright test -c playwright.routes.config.ts`.
 *
 * The Worker in deploy/edge forwards the server's paths. Two wrangler servers run: the one
 * the browser reaches is set up to forward to a stub origin on another loopback port
 * (e2e/support/origin-stub.ts), and a second has no origin set, as a deploy without a server
 * has. Neither forwards anywhere but this machine.
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

const repoRoot = resolve(import.meta.dirname, '../..');
const assembled = join(repoRoot, 'apps/site/dist/app/index.html');

if (!existsSync(assembled)) {
  throw new Error(
    `${assembled} does not exist: the routes spec runs on the assembled deploy folder. Run bun run build:deploy from the repository root first.`,
  );
}

/**
 * Every server listens on a port the OS picks and prints it. Playwright starts them in order and
 * puts each port in the environment (`wait` below), where the next server's command and each
 * worker, which loads this file again, read it. So runs on one machine never share a port.
 */
const port = process.env.PORT_ROUTES ?? '0';

/** The shared secret the configured Worker sends the stub origin. A test value, not a secret. */
const ROUTES_ORIGIN_SECRET = 'routes-spec-origin-secret';

/**
 * The command that serves the deploy folder with `wrangler dev` on a port, with the given
 * Worker variables. wrangler writes scratch files (.wrangler/tmp) where it starts and local
 * state (.wrangler/state) beside the config unless told otherwise, so it starts in a working
 * folder outside the checkout, --persist-to puts the state there too, and the folder is
 * removed when the server exits. It's the server's TMPDIR as well, since bunx installs wrangler
 * there: in the shared one, a second run's install replaces the files this one is running from.
 */
function wranglerDev(serverPort: string, vars: string[]): string {
  const flags = vars.map((entry) => `--var ${entry}`).join(' ');
  // The version the OpenChart site deploys with; wrangler is not a workspace dependency.
  // -c names the real config, whose assets directory resolves from the config's folder.
  return `dir=$(mktemp -d "\${TMPDIR:-/tmp}/openstudio-routes-wrangler.XXXXXX")
trap 'rm -rf "$dir"' EXIT
cd "$dir"
export TMPDIR="$dir"
bunx wrangler@4.166.0 dev -c "${join(repoRoot, 'wrangler.jsonc')}" --persist-to "$dir/state" --local-protocol https --ip 127.0.0.1 --port ${serverPort} --show-interactive-dev-session=false ${flags}`;
}

/** A `wrangler dev` server for Playwright to start, wait for and stop. */
function wranglerServer(wait: RegExp, vars: string[], serverPort = '0') {
  return {
    command: wranglerDev(serverPort, vars),
    cwd: repoRoot,
    wait: { stdout: wait },
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5_000 },
    timeout: 120_000,
  };
}

export default defineConfig({
  testDir: './e2e',
  testMatch: ['routes.spec.ts', 'routes-forwarding.spec.ts'],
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
  metadata: {
    originSecret: ROUTES_ORIGIN_SECRET,
  },
  webServer: [
    {
      command: 'bun e2e/support/origin-stub.ts 0',
      cwd: import.meta.dirname,
      wait: { stdout: /Origin stub: (?<routes_stub_origin>\S+)/ },
      reuseExistingServer: false,
    },
    wranglerServer(
      /Ready on https:\/\/127\.0\.0\.1:(?<port_routes>\d+)/,
      ['OPENSTUDIO_ORIGIN:$ROUTES_STUB_ORIGIN', `OPENSTUDIO_ORIGIN_SECRET:${ROUTES_ORIGIN_SECRET}`],
      port,
    ),
    wranglerServer(/Ready on (?<routes_unconfigured_server>https:\S+)/, []),
  ],
});
