import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { APIRequestContext } from '@playwright/test';
import type { StubRequest } from './support/origin-stub';
import { test as base } from './test';

export const ORIGIN = 'https://studio.steamfield.io';
/**
 * The analytics hosts the build allows in connect-src: the origins there besides the site
 * and GitHub. Production builds with a key, so the routes run against one too.
 */
const ANALYTICS_HOSTS = (() => {
  const home = readFileSync(join(import.meta.dirname, '../dist/index.html'), 'utf8');
  const sources = home.match(/connect-src ([^;"]*)/)?.[1]?.split(' ') ?? [];
  const hosts = sources.filter((source) => !["'self'", 'https://api.github.com'].includes(source));
  if (hosts.length === 0) {
    throw new Error(
      'dist/index.html allows no analytics host. Build as production does: WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build:deploy.',
    );
  }
  return hosts;
})();

/** The stub origin behind the configured Worker: what it received, and the secret it expects. */
interface StubOrigin {
  requests(): Promise<StubRequest[]>;
  secret: string;
}

/** A value playwright.routes.config.ts puts in its metadata. */
function routesSetting(name: string): string {
  const value = test.info().config.metadata[name];
  if (typeof value !== 'string') throw new Error(`playwright.routes.config.ts sets no ${name}.`);
  return value;
}

/** What a server printed when it started; the config's `wait` puts it in the environment. */
function started(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`No server of playwright.routes.config.ts reported ${name}.`);
  return value;
}

/**
 * `test` with the analytics host stubbed: `analytics` lists every request a page sent it.
 * `deploy` sends requests straight to the local server; Playwright's own `request` resolves
 * studio.steamfield.io through DNS rather than the browser's host rule, so it would reach
 * the real host. `unconfigured` does the same for the deploy with no origin set, and
 * `origin` clears the stub origin's request list and reads it.
 */
export const test = base.extend<{
  analytics: string[];
  deploy: APIRequestContext;
  unconfigured: APIRequestContext;
  origin: StubOrigin;
}>({
  deploy: async ({ playwright }, use) => {
    const deploy = await playwright.request.newContext({
      baseURL: `https://127.0.0.1:${started('PORT_ROUTES')}`,
      ignoreHTTPSErrors: true,
    });
    await use(deploy);
    await deploy.dispose();
  },
  unconfigured: async ({ playwright }, use) => {
    const unconfigured = await playwright.request.newContext({
      baseURL: started('ROUTES_UNCONFIGURED_SERVER'),
      ignoreHTTPSErrors: true,
    });
    await use(unconfigured);
    await unconfigured.dispose();
  },
  origin: async ({ playwright }, use) => {
    const stub = await playwright.request.newContext({ baseURL: started('ROUTES_STUB_ORIGIN') });
    await stub.delete('/__stub/requests');
    await use({
      requests: async () => (await stub.get('/__stub/requests')).json(),
      secret: routesSetting('originSecret'),
    });
    await stub.dispose();
  },
  analytics: [
    async ({ context }, use) => {
      const sent: string[] = [];
      for (const host of ANALYTICS_HOSTS) {
        await context.route(`${host}/**`, (route) => {
          sent.push(`${route.request().method()} ${route.request().url()}`);
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            headers: { 'access-control-allow-origin': ORIGIN },
            body: '{}',
          });
        });
      }
      await use(sent);
    },
    // Every test, so no page here reaches the real analytics host.
    { auto: true },
  ],
});
