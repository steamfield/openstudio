/** Checks the built app's SDK boundary after connecting through the actual endpoint form. */
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { openEditor } from './support/shell';

test('connecting a custom endpoint downloads only the OpenAI adapter SDK', async ({ page }) => {
  const scripts: { url: string; body: Promise<string> }[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script')
      scripts.push({ url: response.url(), body: response.text() });
  });
  await page.route('http://localhost:11434/v1/models', (route) =>
    route.fulfill({ json: { data: [{ id: 'test-model' }] } }),
  );
  await openEditor(page);
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  await page.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://localhost:11434/v1');
  await page.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  const before = await Promise.all(
    scripts.map(async ({ url, body }) => ({ url, body: await body })),
  );
  expect(
    before.filter(({ body }) => body.includes('dangerouslyAllowBrowser')).map(({ url }) => url),
  ).toEqual([]);
  const sdk = page.waitForResponse(/\/assets\/openai-chat-[^/]+\.js$/);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await (await sdk).finished();
  await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  const after = await Promise.all(
    scripts.slice(before.length).map(async ({ url, body }) => ({ url, body: await body })),
  );
  expect(
    after.filter(({ body }) => body.includes('dangerouslyAllowBrowser')).map(({ url }) => url),
  ).toEqual([expect.stringMatching(/\/assets\/openai-chat-[^/]+\.js$/)]);
  expect(
    after
      .filter(
        ({ body }) =>
          body.includes('generativelanguage.googleapis.com') || body.includes('api.anthropic.com'),
      )
      .map(({ url }) => url),
  ).toEqual([]);
});

// Boundary: real TLS and a github.io hostname resolved to the local static build.
test('a shared github.io origin disables Remember and explains why', async ({ baseURL }) => {
  if (!baseURL) throw new Error('The static test server URL is required.');
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-github-host-'));
  const key = join(folder, 'key.pem');
  const cert = join(folder, 'cert.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      key,
      '-out',
      cert,
      '-subj',
      '/CN=assistant-review.github.io',
      '-days',
      '1',
    ],
    { stdio: 'ignore' },
  );
  const address = new URL(baseURL);
  address.protocol = 'https:';
  address.hostname = 'assistant-review.github.io';
  const proxy = createServer(
    { key: await readFile(key), cert: await readFile(cert) },
    async (request, response) => {
      try {
        const upstream = await fetch(new URL(request.url ?? '/', baseURL));
        const body = Buffer.from(await upstream.arrayBuffer());
        const html = upstream.headers.get('content-type')?.includes('text/html');
        // A Pages build names its own URL as the script source; a base-path test build
        // names the local server, so rewrite it to this origin as that build would.
        const served = html ? Buffer.from(body.toString().replaceAll(baseURL, address.href)) : body;
        const headers = Object.fromEntries(upstream.headers);
        delete headers['content-length'];
        delete headers['content-encoding'];
        response.writeHead(upstream.status, headers);
        response.end(served);
      } catch (cause) {
        response.writeHead(502);
        response.end(cause instanceof Error ? cause.name : 'Proxy failed');
      }
    },
  );
  try {
    await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
    const bound = proxy.address();
    if (!bound || typeof bound === 'string') throw new Error('The TLS proxy did not bind.');
    address.port = String(bound.port);
    const browser = await chromium.launch({
      args: ['--host-resolver-rules=MAP assistant-review.github.io 127.0.0.1', '--no-proxy-server'],
    });
    try {
      const context = await browser.newContext({ baseURL: address.href, ignoreHTTPSErrors: true });
      const shared = await context.newPage();
      await openEditor(shared);
      await shared.getByRole('button', { name: 'Assistant', exact: true }).click();
      await expect(
        shared.getByRole('checkbox', { name: 'Remember on this device', exact: true }),
      ).toBeDisabled();
      await expect(
        shared.getByText(
          'This address is shared with other sites, so keys can’t be remembered here.',
          { exact: true },
        ),
      ).toBeVisible();
    } finally {
      await browser.close();
    }
  } finally {
    await new Promise<void>((resolve, reject) =>
      proxy.close((error) => (error ? reject(error) : resolve())),
    );
    await rm(folder, { recursive: true, force: true });
  }
});

for (const width of [1280, 1440])
  test(`first-run setup fits at ${width} and owns the docked primary action`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openEditor(page);
    const proceed = page.getByRole('button', { name: 'Proceed', exact: true });
    const primaryFill = await proceed.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    );
    await page.getByRole('button', { name: 'Assistant', exact: true }).click();
    const signIn = page.getByRole('button', { name: 'Sign in with OpenRouter', exact: true });
    await expect(signIn).toBeInViewport();
    const spend = await page
      .getByRole('textbox', { name: 'Spend limit in US dollars', exact: true })
      .boundingBox();
    const unit = await page.getByText('USD', { exact: true }).boundingBox();
    expect((spend?.width ?? 0) + (unit?.width ?? 0)).toBe(96);
    await expect(page.getByRole('button', { name: 'Paste a key', exact: true })).toBeInViewport();
    await expect(
      page.getByRole('button', { name: 'Use an endpoint', exact: true }),
    ).toBeInViewport();
    await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toHaveCount(0);
    expect(await signIn.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
      primaryFill,
    );
    if (width === 1440)
      expect(
        await proceed.evaluate((element) => getComputedStyle(element).backgroundColor),
      ).not.toBe(primaryFill);
    if (width === 1440) {
      await page.getByRole('link', { name: /^Publish(, \d+ checks?)?$/, exact: true }).click();
      const embed = page.getByRole('button', { name: 'Download embed', exact: true });
      await expect(signIn).toBeInViewport();
      expect(await embed.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(
        primaryFill,
      );
      await page.getByRole('button', { name: 'Close the assistant', exact: true }).click();
      await expect
        .poll(() => embed.evaluate((element) => getComputedStyle(element).backgroundColor))
        .toBe(primaryFill);
      await page.getByRole('link', { name: 'Visualize', exact: true }).click();
    } else {
      await page.getByRole('button', { name: 'Close the assistant', exact: true }).click();
    }
    await expect
      .poll(() => proceed.evaluate((element) => getComputedStyle(element).backgroundColor))
      .toBe(primaryFill);
  });
