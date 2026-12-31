/** Exercises the setup card across real popup, callback-asset and same-tab navigation boundaries. */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { openEditor } from './support/shell';

const SESSION = 'openstudio-openrouter-signin';
const CALLBACK = 'openstudio-openrouter-callback';

async function setup(page: Page) {
  await openEditor(page);
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }),
  ).toBeVisible();
}
async function provider(context: BrowserContext) {
  await context.route('https://openrouter.ai/api/v1/key', (route) =>
    route.fulfill({ json: { data: { label: 'test' } } }),
  );
  await context.route('https://openrouter.ai/api/v1/models', (route) =>
    route.fulfill({
      json: { data: [{ id: 'test-model', name: 'Test model', supported_parameters: ['tools'] }] },
    }),
  );
}
function readStorage(page: Page) {
  return page.evaluate(
    ({ session, callback }) => ({
      session: sessionStorage.getItem(session),
      callback: sessionStorage.getItem(callback),
    }),
    { session: SESSION, callback: CALLBACK },
  );
}

test('popup survives a severed opener, rejects mismatched state, and exchanges S256 proof', async ({
  page,
  context,
}) => {
  await provider(context);
  await setup(page);
  await page.getByRole('textbox', { name: 'Spend limit in US dollars', exact: true }).fill('12');
  await page.getByRole('button', { name: /Key expires$/ }).click();
  await page.getByRole('option', { name: 'In 7 days', exact: true }).click();
  let authorization: URL | undefined;
  await context.route('https://openrouter.ai/auth?*', async (route) => {
    authorization = new URL(route.request().url());
    await route.fulfill({
      contentType: 'text/html',
      headers: { 'Cross-Origin-Opener-Policy': 'same-origin' },
      body: '<p>Authorize OpenStudio</p>',
    });
  });
  const exchanges: { code: string; code_verifier: string; code_challenge_method: string }[] = [];
  await context.route('https://openrouter.ai/api/v1/auth/keys', async (route) => {
    exchanges.push(route.request().postDataJSON());
    await route.fulfill({ json: { key: 'sk-or-v1-test0000' } });
  });
  const popupReady = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  const popup = await popupReady;
  await expect(popup.getByText('Authorize OpenStudio', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Finish in the OpenRouter window', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Open OpenRouter in this tab', exact: true }),
  ).toBeVisible();
  if (!authorization) throw new Error('The popup did not reach OpenRouter.');
  const parameters = authorization.searchParams;
  const callbackUrl = new URL('openrouter-callback.html', page.url());
  expect(Object.fromEntries(parameters)).toEqual({
    callback_url: callbackUrl.href,
    code_challenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    code_challenge_method: 'S256',
    limit: '12',
    expiration: '7-days',
    key_label: 'OpenStudio',
    state: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
  });
  await page.evaluate((state) => {
    const channel = new BroadcastChannel(`openstudio-openrouter-${state}`);
    channel.postMessage({ code: 'forged-code', state: 'wrong-state' });
    channel.close();
  }, parameters.get('state'));
  await expect(
    page.getByRole('heading', { name: 'Finish in the OpenRouter window', exact: true }),
  ).toBeVisible();
  callbackUrl.search = new URLSearchParams({
    code: 'valid-popup-code',
    state: parameters.get('state') ?? '',
  }).toString();
  await popup.goto(callbackUrl.href);
  await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  expect(exchanges).toEqual([
    {
      code: 'valid-popup-code',
      code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      code_challenge_method: 'S256',
    },
  ]);
  expect(await readStorage(page)).toEqual({ session: null, callback: null });
  expect(await page.evaluate(() => Object.fromEntries(Object.entries(sessionStorage)))).toEqual({
    'openstudio.assistant-open': expect.any(String),
  });
  const proof = await page.evaluate(async (verifier) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');
  }, exchanges[0].code_verifier);
  expect(parameters.get('code_challenge')).toBe(proof);
});

test('same-tab sign-in saves and returns to the actual chart, then exchanges once', async ({
  page,
  context,
}) => {
  await provider(context);
  await setup(page);
  const returnTo = page.url();
  await page.getByText('Remember on this device', { exact: true }).click();
  let authorization: URL | undefined;
  await context.route('https://openrouter.ai/auth?*', async (route) => {
    authorization = new URL(route.request().url());
    await route.fulfill({ contentType: 'text/html', body: '<p>Authorize this tab</p>' });
  });
  const exchanges: unknown[] = [];
  await context.route('https://openrouter.ai/api/v1/auth/keys', async (route) => {
    exchanges.push(route.request().postDataJSON());
    await route.fulfill({ json: { key: 'sk-or-v1-test0000' } });
  });
  const popupReady = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  const popup = await popupReady;
  await expect(popup.getByText('Authorize this tab', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open OpenRouter in this tab', exact: true }).click();
  await expect(page.getByText('Authorize this tab', { exact: true })).toBeVisible();
  if (!authorization) throw new Error('Same-tab authorization did not begin.');
  expect(authorization.searchParams.get('limit')).toBe('10');
  expect(authorization.searchParams.get('expiration')).toBe('30-days');
  const callbackUrl = new URL(authorization.searchParams.get('callback_url') ?? '');
  callbackUrl.search = new URLSearchParams({
    code: 'same-tab-code',
    state: 'wrong-state',
  }).toString();
  await page.goto(callbackUrl.href);
  await expect(page.getByRole('status')).toHaveText(
    'OpenRouter sign-in did not match this tab. Return to OpenStudio to start sign-in again.',
  );
  const saved = JSON.parse((await readStorage(page)).session ?? 'null');
  expect(saved).toEqual({
    verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    state: authorization.searchParams.get('state'),
    returnTo,
  });
  callbackUrl.searchParams.set('state', saved.state);
  await page.goto(callbackUrl.href);
  await expect(page).toHaveURL(returnTo);
  await expect(page.getByRole('region', { name: 'Assistant', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await expect(page.getByText(/remembered on this device/)).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await readStorage(page)).toEqual({ session: null, callback: null });
  expect(await page.evaluate(() => Object.fromEntries(Object.entries(sessionStorage)))).toEqual({
    'openstudio.assistant-open': expect.any(String),
  });
  expect(exchanges).toEqual([
    { code: 'same-tab-code', code_verifier: saved.verifier, code_challenge_method: 'S256' },
  ]);
  await page.getByRole('button', { name: 'Close the assistant', exact: true }).click();
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  expect(exchanges).toEqual([
    { code: 'same-tab-code', code_verifier: saved.verifier, code_challenge_method: 'S256' },
  ]);
});

test('Cancel aborts the waiting sign-in, and a fresh popup discards stale handshake storage', async ({
  page,
  context,
}) => {
  await provider(context);
  await setup(page);
  await context.route('https://openrouter.ai/auth?*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Authorize OpenStudio</p>' }),
  );
  const popupReady = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  const popup = await popupReady;
  await expect(popup.getByText('Authorize OpenStudio', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.poll(() => popup.isClosed()).toBe(true);
  await expect(
    page.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }),
  ).toBeVisible();
  await page.evaluate(
    ({ session, callback }) => {
      sessionStorage.setItem(
        session,
        JSON.stringify({ verifier: 'a'.repeat(43), state: 'stale-state', returnTo: location.href }),
      );
      sessionStorage.setItem(
        callback,
        JSON.stringify({ code: 'stale-code', state: 'stale-state' }),
      );
      sessionStorage.setItem('unrelated', 'keep');
    },
    { session: SESSION, callback: CALLBACK },
  );
  await context.unroute('https://openrouter.ai/auth?*');
  await context.route('https://openrouter.ai/auth?*', async (route) => {
    const authorization = new URL(route.request().url());
    const callback = new URL(authorization.searchParams.get('callback_url') ?? '');
    callback.search = new URLSearchParams({
      code: 'fresh-code',
      state: authorization.searchParams.get('state') ?? '',
    }).toString();
    await route.fulfill({ status: 302, headers: { Location: callback.href } });
  });
  const exchanges: unknown[] = [];
  await context.route('https://openrouter.ai/api/v1/auth/keys', async (route) => {
    exchanges.push(route.request().postDataJSON());
    await route.fulfill({ json: { key: 'sk-or-v1-test0000' } });
  });
  await page.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  expect(exchanges).toEqual([
    {
      code: 'fresh-code',
      code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      code_challenge_method: 'S256',
    },
  ]);
  expect(await readStorage(page)).toEqual({ session: null, callback: null });
  expect(await page.evaluate(() => Object.fromEntries(Object.entries(sessionStorage)))).toEqual({
    'openstudio.assistant-open': expect.any(String),
    unrelated: 'keep',
  });
});

// Boundary: an exchanged callback key survives the originating editor being unmounted.
test('an in-flight same-tab exchange keeps its key after leaving the chart', async ({
  page,
  context,
}) => {
  await provider(context);
  await setup(page);
  await page.getByText('Remember on this device', { exact: true }).click();
  let authorization: URL | undefined;
  await context.route('https://openrouter.ai/auth?*', async (route) => {
    authorization = new URL(route.request().url());
    await route.fulfill({ contentType: 'text/html', body: '<p>Authorize this tab</p>' });
  });
  const received = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const exchanges: unknown[] = [];
  await context.route('https://openrouter.ai/api/v1/auth/keys', async (route) => {
    exchanges.push(route.request().postDataJSON());
    received.resolve();
    await release.promise;
    await route.fulfill({ json: { key: 'sk-or-v1-test0000' } });
  });
  const popupReady = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  const popup = await popupReady;
  await expect(popup.getByText('Authorize this tab', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open OpenRouter in this tab', exact: true }).click();
  await expect(page.getByText('Authorize this tab', { exact: true })).toBeVisible();
  if (!authorization) throw new Error('Same-tab authorization did not begin.');
  const callback = new URL(authorization.searchParams.get('callback_url') ?? '');
  callback.search = new URLSearchParams({
    code: 'held-code',
    state: authorization.searchParams.get('state') ?? '',
  }).toString();
  await page.goto(callback.href);
  await received.promise;
  await expect(page.getByText('Connecting', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const response = page.waitForResponse('https://openrouter.ai/api/v1/auth/keys');
  release.resolve();
  await (await response).finished();
  await page.getByRole('link', { name: 'Amazon pulls away from its peers', exact: true }).click();
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await expect(page.getByText(/remembered on this device/)).toBeVisible();
  await page.keyboard.press('Escape');
  expect(exchanges).toEqual([
    {
      code: 'held-code',
      code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      code_challenge_method: 'S256',
    },
  ]);
});

// Boundary: a failed WebCrypto handshake must not leak Remember into a later callback reload.
test('failed same-tab cryptography leaves a later callback key in this tab only', async ({
  page,
  context,
}) => {
  await provider(context);
  await setup(page);
  await page.getByText('Remember on this device', { exact: true }).click();
  await context.route('https://openrouter.ai/auth?*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Authorize OpenStudio</p>' }),
  );
  await context.route('https://openrouter.ai/api/v1/auth/keys', (route) =>
    route.fulfill({ json: { key: 'sk-or-v1-test0000' } }),
  );
  const popupReady = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  const popup = await popupReady;
  await expect(popup.getByText('Authorize OpenStudio', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    crypto.subtle.digest = () =>
      Promise.reject(new DOMException('Digest unavailable', 'OperationError'));
  });
  await page.getByRole('button', { name: 'Open OpenRouter in this tab', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'OpenRouter sign-in could not finish. Start sign-in again.',
  );
  // The callback asset normally supplies this matching protocol pair before returning to the editor.
  await page.evaluate(
    ({ session, callback }) => {
      const state = 'later-state';
      sessionStorage.setItem(
        session,
        JSON.stringify({ verifier: 'v'.repeat(43), state, returnTo: location.href }),
      );
      sessionStorage.setItem(callback, JSON.stringify({ code: 'later-code', state }));
    },
    { session: SESSION, callback: CALLBACK },
  );
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await expect(
    page.getByText('OpenRouter key ••••0000, this tab only', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/remembered on this device/)).toHaveCount(0);
});

// Boundary: popup callback exchange still connects when the browser refuses remembered-key writes.
test('a remembered sign-in falls back to this tab and explains unavailable key storage', async ({
  page,
  context,
}) => {
  await provider(context);
  await setup(page);
  await page.getByText('Remember on this device', { exact: true }).click();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'keys') throw new DOMException('Storage full', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });
  await context.route('https://openrouter.ai/auth?*', async (route) => {
    const authorization = new URL(route.request().url());
    const callback = new URL(authorization.searchParams.get('callback_url') ?? '');
    callback.search = new URLSearchParams({
      code: 'quota-code',
      state: authorization.searchParams.get('state') ?? '',
    }).toString();
    await route.fulfill({ status: 302, headers: { Location: callback.href } });
  });
  await context.route('https://openrouter.ai/api/v1/auth/keys', (route) =>
    route.fulfill({ json: { key: 'sk-or-v1-test0000' } }),
  );
  await page.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await expect(
    page.getByText('OpenRouter key ••••0000, this tab only', { exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alert')).toHaveText(
    'This browser can’t remember keys here. Keep the key for this tab only.',
  );
});
