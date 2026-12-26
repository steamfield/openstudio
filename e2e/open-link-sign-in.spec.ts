/** Chart links across sign-in: another site's page, SameSite cookies, form redirects and tab storage. */
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
import { createServer, type RequestListener } from 'node:http';
import { deflateRawSync } from 'node:zlib';
import chartLinks from '@openstudio/core/test/fixtures/chart-links.json' with { type: 'json' };
import type { BrowserContext, Page } from '@playwright/test';
import type { Accounts } from '../apps/web/src/test/local-server-process';
import { expect, test } from './support/accounts';
import { createSampleChart, SAMPLE_TITLE } from './support/library';
import { test as localTest } from './support/local';
import { expectChartTitle } from './support/tabs';

/** The session-storage key the sign-in pages and the editor share. */
const LINK_AFTER_SIGN_IN = 'openstudio:link-after-sign-in';
const TITLE = 'Life expectancy';
const SHORT_PAYLOAD = chartLinks[0].payloads.node;
const SHORT_LINK = `#/open?openchart=10&spec=${SHORT_PAYLOAD}`;
const LINK_MESSAGE = 'Sign in to open the chart from your link.';
const EMPTY_LINK =
  'This link has no chart in it. Go back to where you found it and open it again.';

/** The longest link Studio supports, address included. */
const SUPPORTED_LENGTH = 500_000;

/** A link of the longest supported length, whose chart barely compresses. */
function longestLink(origin: string): { hash: string; payload: string } {
  const spec = JSON.parse(chartLinks[0].text);
  const noise = Array.from({ length: 11_000 }, (_, block) =>
    createHash('sha256').update(String(block)).digest('base64'),
  ).join('');
  spec.data[0].notes = noise;
  const payload = deflateRawSync(JSON.stringify(spec)).toString('base64url');
  // Studio ignores a parameter it doesn't know, so padding reaches the exact length.
  const start = `#/open?openchart=10&spec=${payload}&pad=`;
  const padding = SUPPORTED_LENGTH - `${origin}/${start}`.length;
  expect(padding).toBeGreaterThan(0);
  expect(payload.length).toBeGreaterThan(450_000);
  return { hash: start + 'x'.repeat(padding), payload };
}

/** Serves `listener` on a free loopback port while `use` runs. */
async function serving(listener: RequestListener, use: (port: number) => Promise<void>) {
  const server = createServer(listener);
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No free loopback port.');
    await use(address.port);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

/** Records what the browser sends and where it is redirected. Fragments are never sent. */
function recordTraffic(context: BrowserContext) {
  const sent: { method: string; url: string; body: string }[] = [];
  const headers: Promise<unknown>[] = [];
  context.on('request', (request) => {
    sent.push({
      method: request.method(),
      url: request.url().split('#')[0],
      body: request.postData() ?? '',
    });
  });
  // Read with the response, when the request's cookies are known. A cookie may be cleared again
  // before the test ends, so each one is recorded as it is set.
  context.on('response', (response) => {
    if (response.request().isNavigationRequest())
      headers.push(response.request().allHeaders(), response.headersArray());
  });
  return { sent, headers };
}

/** Checks that no request, page header, redirect or cookie held any part of `payload`. */
async function expectUnsent(
  context: BrowserContext,
  traffic: ReturnType<typeof recordTraffic>,
  payload: string,
) {
  const headers = await Promise.all(traffic.headers);
  expect(headers.length).toBeGreaterThan(0);
  const seen = JSON.stringify([traffic.sent, headers, await context.cookies()]);
  for (const part of [payload.slice(0, 40), payload.slice(-40)]) expect(seen).not.toContain(part);
}

async function submitPassword(page: Page, accounts: Accounts, password = accounts.admin.password) {
  await page.getByLabel('Email', { exact: true }).fill(accounts.admin.email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

async function submitToken(page: Page, token: string) {
  await page.getByLabel('Token', { exact: true }).fill(token);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

async function expectLinkMessage(page: Page, payload: string) {
  const message = page.getByText(LINK_MESSAGE, { exact: true });
  await expect(message).toBeVisible();
  await expect(message).toHaveAttribute('aria-live', 'polite');
  // A screen reader reads the first field on arrival, and this message with it.
  await expect(page.getByLabel(/^(Email|Token)$/)).toHaveAccessibleDescription(
    new RegExp(`^${LINK_MESSAGE}`),
  );
  const html = await page.content();
  for (const part of [payload.slice(0, 40), payload.slice(-40)]) expect(html).not.toContain(part);
}

async function expectLinkedChart(page: Page, address: string) {
  await expect(page.getByRole('heading', { name: TITLE, level: 1, exact: true })).toBeVisible();
  expect(page.url() === address).toBe(true);
}

const heldLink = (page: Page) =>
  page.evaluate((key) => sessionStorage.getItem(key), LINK_AFTER_SIGN_IN);

// Boundary: another site's page. page.goto would send the Strict cookie and hide the fault.
test('a signed-in member follows a link from another site without signing in again', async ({
  page, context, accounts,
}) => {
  await accounts.signIn(context, accounts.accounts.admin.email);
  const address = `${accounts.origin}/${SHORT_LINK}`;
  const site: RequestListener = (_request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end(`<!doctype html><a href="${address.replaceAll('&', '&amp;')}">Edit in Studio</a>`);
  };
  await serving(site, async (port) => {
    await page.goto(`http://localhost:${port}/`);
    const documents: { path: string; session: Promise<boolean> }[] = [];
    page.on('request', (request) => {
      if (request.isNavigationRequest())
        documents.push({
          path: request.url().split('#')[0].slice(accounts.origin.length),
          session: request
            .allHeaders()
            .then(({ cookie = '' }) => cookie.includes('openstudio_session=')),
        });
    });
    const traffic = recordTraffic(context);
    await page.getByRole('link', { name: 'Edit in Studio' }).click();
    await expectLinkedChart(page, address);
    expect(
      await Promise.all(documents.map(async ({ path, session }) => [path, await session])),
    ).toEqual([
      ['/', false],
      ['/sign-in', false],
      ['/', true],
    ]);
    expect(await heldLink(page)).toBeNull();
    await expectUnsent(context, traffic, SHORT_PAYLOAD);
  });
});

test('the longest link survives a wrong password then a right one, and opens an editable chart', async ({
  page, context, accounts,
}) => {
  const { hash, payload } = longestLink(accounts.origin);
  const address = `${accounts.origin}/${hash}`;
  expect(address).toHaveLength(SUPPORTED_LENGTH);
  const traffic = recordTraffic(context);
  await page.goto(address);
  await expect(page).toHaveURL(`${accounts.origin}/sign-in`);
  await expectLinkMessage(page, payload);
  await submitPassword(page, accounts.accounts, 'wrong password');
  await expect(page.getByRole('alert')).toContainText('Wrong email or password');
  await expectLinkMessage(page, payload);
  await submitPassword(page, accounts.accounts);
  await expectLinkedChart(page, address);
  expect(traffic.sent.filter(({ method }) => method === 'POST').map(({ url }) => url)).toEqual([
    `${accounts.origin}/sign-in`,
    `${accounts.origin}/sign-in`,
  ]);
  await expectUnsent(context, traffic, payload);
  await page.getByRole('button', { name: 'Edit chart', exact: true }).click();
  await expectChartTitle(page, TITLE);
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
  const chart = page.url();
  await page.reload();
  await expectChartTitle(page, TITLE);
  expect(page.url()).toBe(chart);
});

test('a held link is dropped when the person signs in to another chart', async ({
  page, context, accounts,
}) => {
  await accounts.signIn(context, accounts.accounts.admin.email);
  const chart = `${accounts.origin}/#/chart/${await createSampleChart(page)}/visualize/refine`;
  await context.clearCookies();
  await page.goto('about:blank');
  await page.goto(`${accounts.origin}/${SHORT_LINK}`);
  await expect(page).toHaveURL(`${accounts.origin}/sign-in`);
  expect(await heldLink(page)).toBe(SHORT_LINK);
  await expectLinkMessage(page, SHORT_PAYLOAD);
  await page.goto(chart);
  await expect(page.getByText(LINK_MESSAGE, { exact: true })).toBeHidden();
  await submitPassword(page, accounts.accounts);
  await expectChartTitle(page, SAMPLE_TITLE);
  expect(page.url()).toBe(chart);
  expect(await heldLink(page)).toBeNull();
});

test('a browser that denies session storage is told to open the link again after signing in', async ({
  page, accounts,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('Storage is denied.', 'SecurityError');
      },
    });
  });
  await page.goto(`${accounts.origin}/${SHORT_LINK}`);
  await submitPassword(page, accounts.accounts);
  await expect(page.getByText(EMPTY_LINK, { exact: true })).toBeVisible();
  expect(page.url()).toBe(`${accounts.origin}/#/open`);
});

const CLIENT = { id: 'studio', secret: 'client-secret-value' };

/** An OpenID Connect provider that signs everyone in as `email`, answering at its own origin. */
function identityProvider(email: string): RequestListener {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let nonce = '';
  const token = (issuer: string) => {
    const now = Math.floor(Date.now() / 1000);
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const claims = {
      iss: issuer, aud: CLIENT.id, sub: 'ada', iat: now, exp: now + 300,
      nonce, email, email_verified: true,
    };
    const input = `${encode({ alg: 'RS256', kid: 'key' })}.${encode(claims)}`;
    return `${input}.${sign('sha256', Buffer.from(input), privateKey).toString('base64url')}`;
  };
  return (request, response) => {
    const issuer = `http://${request.headers.host}`;
    const url = new URL(request.url ?? '/', issuer);
    if (url.pathname === '/authorize') {
      nonce = url.searchParams.get('nonce') ?? '';
      const back = new URL(url.searchParams.get('redirect_uri') ?? '');
      back.searchParams.set('code', 'one-time-code');
      back.searchParams.set('state', url.searchParams.get('state') ?? '');
      response.writeHead(302, { location: back.href }).end();
      return;
    }
    const answers: Record<string, () => object> = {
      '/.well-known/openid-configuration': () => ({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
      }),
      '/jwks': () => ({
        keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'key', alg: 'RS256', use: 'sig' }],
      }),
      '/token': () => ({ access_token: 'opaque', token_type: 'Bearer', id_token: token(issuer) }),
    };
    const answer = answers[url.pathname];
    response.writeHead(answer ? 200 : 404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(answer?.() ?? {}));
  };
}

// Boundary: the tab leaves for the provider's site and comes back through its redirects.
test('the longest link survives organization sign-in', async ({ page, context, accounts }) => {
  await serving(identityProvider(accounts.accounts.admin.email), async (port) => {
    await accounts.restart({
      publicUrl: 'localhost',
      env: {
        OPENSTUDIO_OIDC_ISSUER: `http://127.0.0.1:${port}`,
        OPENSTUDIO_OIDC_CLIENT_ID: CLIENT.id,
        OPENSTUDIO_OIDC_CLIENT_SECRET: CLIENT.secret,
      },
    });
    const origin = accounts.publicOrigin;
    await accounts.signIn(context, accounts.accounts.admin.email);
    await page.goto(`${origin}/#/admin/sign-in`);
    await page.getByText('Allow organization sign-in', { exact: true }).click();
    await expect(page.getByRole('switch', { name: 'Allow organization sign-in' })).toBeChecked();
    await context.clearCookies();
    await page.goto('about:blank');

    const { hash, payload } = longestLink(origin);
    const traffic = recordTraffic(context);
    await page.goto(`${origin}/${hash}`);
    await page.getByRole('button', { name: 'Sign in with your organization' }).click();
    await expectLinkedChart(page, `${origin}/${hash}`);
    expect(traffic.sent.some(({ url }) => url.startsWith(`http://127.0.0.1:${port}/authorize?`))).toBe(true);
    await expectUnsent(context, traffic, payload);
  });
});

localTest('the longest link survives a wrong access token then the right one', async ({
  page, context, local,
}) => {
  await local.restart({ env: { OPENSTUDIO_PUBLIC_URL: local.origin } });
  const { hash, payload } = longestLink(local.origin);
  const traffic = recordTraffic(context);
  await page.goto(`${local.origin}/${hash}`);
  await expectLinkMessage(page, payload);
  await submitToken(page, 'wrong-token');
  await expect(page.getByRole('alert')).toHaveText("That token doesn't match.");
  await expectLinkMessage(page, payload);
  await submitToken(page, local.token);
  await expectLinkedChart(page, `${local.origin}/${hash}`);
  expect(await heldLink(page)).toBeNull();
  expect(traffic.sent.filter(({ method, url }) => method === 'POST' && url.endsWith('/sign-in')).map(({ body }) => body)).toEqual([
    'token=wrong-token',
    `token=${local.token}`,
  ]);
  await expectUnsent(context, traffic, payload);
});

localTest('full session storage ends token sign-in at the empty link, not at an earlier one', async ({
  page, local,
}) => {
  await local.restart({ env: { OPENSTUDIO_PUBLIC_URL: local.origin } });
  await page.goto(`${local.origin}/${SHORT_LINK}`);
  expect(await heldLink(page)).toBe(SHORT_LINK);
  await page.evaluate(() => {
    let filler = 'x'.repeat(1_000_000);
    for (let index = 0; filler; index++) {
      try {
        sessionStorage.setItem(`filler-${index}`, filler);
      } catch {
        filler = filler.slice(0, Math.floor(filler.length / 2));
      }
    }
  });
  await page.goto('about:blank');
  await page.goto(`${local.origin}/${longestLink(local.origin).hash}`);
  await submitToken(page, 'wrong-token');
  await expect(page.getByRole('alert')).toHaveText("That token doesn't match.");
  await submitToken(page, local.token);
  await expect(page.getByText(EMPTY_LINK, { exact: true })).toBeVisible();
  expect(page.url()).toBe(`${local.origin}/#/open`);
});
