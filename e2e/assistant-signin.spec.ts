/** Real popup, callback asset, and same-tab navigation boundaries before panel integration. */

import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';

// The setup card lands in phase 4. Bundle the public API so these tests can call it
// in the built app without adding a test entry point to the shipped application.
const moduleSource = execFileSync(
  'bun',
  ['build', './apps/web/src/assistant/keys/openrouter-pkce.ts', '--target=browser'],
  { encoding: 'utf8' },
);
const SESSION = 'openstudio-openrouter-signin';
const CALLBACK = 'openstudio-openrouter-callback';
const INCOMPLETE = 'OpenRouter did not return a code and state. Start sign-in again.';

function readStorage(page: Page) {
  return page.evaluate(() => Object.fromEntries(Object.entries(sessionStorage)));
}

async function loadSignIn(page: Page) {
  await page.route('**/assets/signin-contract.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: moduleSource,
    }),
  );
  await page.goto('./');
}

async function startPopup(page: Page) {
  await page.evaluate(() => {
    const moduleUrl = new URL('assets/signin-contract.js', location.href).href;
    window.signIn = import(moduleUrl)
      .then((pkce) =>
        pkce.signInWithPopup({ limitUsd: 12, expiresInDays: 7 }, new AbortController().signal),
      )
      .then(
        (key) => ({ key }),
        (error) => ({ name: error.name, message: error.message }),
      );
  });
}

declare global {
  interface Window {
    signIn: Promise<{ key?: string; name?: string; message?: string }>;
    callbackMessages: unknown[];
  }
}

test('popup survives a severed opener, rejects mismatched state, and exchanges S256 proof', async ({
  page,
  context,
}) => {
  await loadSignIn(page);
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
    await route.fulfill({ json: { key: 'popup-key' } });
  });
  const popupReady = context.waitForEvent('page');
  await startPopup(page);
  const popup = await popupReady;
  await expect(popup.getByText('Authorize OpenStudio', { exact: true })).toBeVisible();
  expect(authorization).toBeDefined();
  const parameters = authorization!.searchParams;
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
  await popup.goto(callbackUrl.href);
  await expect(popup.getByRole('status')).toHaveText(INCOMPLETE);
  expect(
    await popup.evaluate(() => ({
      policy: document
        .querySelector('meta[http-equiv="Content-Security-Policy"]')
        ?.getAttribute('content'),
      scripts: [...document.scripts].map((script) => ({
        source: script.getAttribute('src'),
        inline: script.textContent,
      })),
    })),
  ).toEqual({
    policy: "script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
    scripts: [{ source: './openrouter-callback.js', inline: '' }],
  });
  await popup.evaluate((state) => {
    const channel = new BroadcastChannel(`openstudio-openrouter-${state}`);
    channel.postMessage({ code: 'forged-code', state: 'wrong-state' });
    channel.close();
  }, parameters.get('state')!);
  callbackUrl.search = new URLSearchParams({
    code: 'valid-popup-code',
    state: parameters.get('state')!,
  }).toString();
  await popup.goto(callbackUrl.href);
  expect(await page.evaluate(() => window.signIn)).toEqual({ key: 'popup-key' });
  expect(exchanges).toEqual([
    {
      code: 'valid-popup-code',
      code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      code_challenge_method: 'S256',
    },
  ]);
  expect(await readStorage(page)).toEqual({});
  const proof = await page.evaluate(async (verifier) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');
  }, exchanges[0].code_verifier);
  expect(parameters.get('code_challenge')).toBe(proof);
});

test('same-tab navigation returns to the chart, exchanges once, and never stores the key', async ({
  page,
  context,
}) => {
  await loadSignIn(page);
  const returnTo = `${page.url()}#/chart/signin-return/visualize`;
  let authorization: URL | undefined;
  await context.route('https://openrouter.ai/auth?*', async (route) => {
    authorization = new URL(route.request().url());
    await route.fulfill({ contentType: 'text/html', body: '<p>Authorize this tab</p>' });
  });
  await page.evaluate(async (returnTo) => {
    const pkce = await import(new URL('assets/signin-contract.js', location.href).href);
    await pkce.signInInThisTab(undefined, returnTo);
  }, returnTo);
  await expect(page.getByText('Authorize this tab', { exact: true })).toBeVisible();
  expect(authorization!.searchParams.get('limit')).toBe('10');
  expect(authorization!.searchParams.get('expiration')).toBe('30-days');
  const callbackUrl = new URL(authorization!.searchParams.get('callback_url')!);
  callbackUrl.search = new URLSearchParams({
    code: 'same-tab-code',
    state: authorization!.searchParams.get('state')!,
  }).toString();
  await page.goto(new URL('./', callbackUrl).href);
  const storedHandshake = await readStorage(page);
  expect(storedHandshake).toEqual({ [SESSION]: expect.any(String) });
  const saved = JSON.parse(storedHandshake[SESSION]);
  expect(saved).toEqual({
    verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    state: authorization!.searchParams.get('state'),
    returnTo,
  });
  const wrongCallback = new URL(callbackUrl);
  wrongCallback.searchParams.set('state', 'wrong-state');
  await page.goto(wrongCallback.href);
  await expect(page.getByRole('status')).toHaveText(
    'OpenRouter sign-in did not match this tab. Start sign-in again.',
  );
  expect(await readStorage(page)).toEqual(storedHandshake);
  await page.goto(callbackUrl.href);
  await expect(page).toHaveURL(returnTo);
  expect(await readStorage(page)).toEqual({
    [SESSION]: JSON.stringify(saved),
    [CALLBACK]: JSON.stringify({ code: 'same-tab-code', state: saved.state }),
  });
  const exchanges: { code: string; code_verifier: string; code_challenge_method: string }[] = [];
  await context.route('https://openrouter.ai/api/v1/auth/keys', async (route) => {
    exchanges.push(route.request().postDataJSON());
    await route.fulfill({ json: { key: 'same-tab-key' } });
  });
  expect(
    await page.evaluate(async () => {
      const pkce = await import(new URL('assets/signin-contract.js', location.href).href);
      return {
        key: await pkce.finishSignInInThisTab(),
        second: await pkce.finishSignInInThisTab(),
        storage: Object.fromEntries(Object.entries(sessionStorage)),
      };
    }),
  ).toEqual({ key: 'same-tab-key', second: null, storage: {} });
  expect(exchanges).toEqual([
    { code: 'same-tab-code', code_verifier: saved.verifier, code_challenge_method: 'S256' },
  ]);
});

for (const query of ['state=missing-code', 'code=missing-state']) {
  test(`callback ${query} displays a sentence and broadcasts nothing`, async ({
    page,
    context,
  }) => {
    await loadSignIn(page);
    const state = new URLSearchParams(query).get('state') ?? 'null';
    await page.evaluate((state) => {
      window.callbackMessages = [];
      const channel = new BroadcastChannel(`openstudio-openrouter-${state}`);
      channel.onmessage = (event) => window.callbackMessages.push(event.data);
    }, state);
    const callback = await context.newPage();
    await callback.goto(new URL(`openrouter-callback.html?${query}`, page.url()).href);
    await expect(callback.getByRole('status')).toHaveText(INCOMPLETE);
    await callback.evaluate((state) => {
      const channel = new BroadcastChannel(`openstudio-openrouter-${state}`);
      channel.postMessage('callback-finished');
      channel.close();
    }, state);
    await expect
      .poll(() => page.evaluate(() => window.callbackMessages))
      .toEqual(['callback-finished']);
    await callback.close();
  });
}

test('sandbox popup blocking reports the fallback error through the public API', async ({
  page,
}) => {
  await loadSignIn(page);
  await page.route('**/assets/signin-sandbox.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `import { signInWithPopup } from './signin-contract.js';
      try {
        await signInWithPopup({limitUsd:10,expiresInDays:30},new AbortController().signal);
        parent.postMessage({name:'unexpected-success'},parent.location.origin);
      } catch(error) {
        parent.postMessage({name:error.name,message:error.message},parent.location.origin);
      }`,
    }),
  );
  expect(
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const frame = document.createElement('iframe');
          frame.sandbox.add('allow-scripts', 'allow-same-origin');
          const scriptUrl = new URL('assets/signin-sandbox.js', location.href).href;
          window.addEventListener('message', function receive(event) {
            if (event.source !== frame.contentWindow) return;
            window.removeEventListener('message', receive);
            frame.remove();
            resolve(event.data);
          });
          frame.srcdoc = `<script type="module" src="${scriptUrl}"></script>`;
          document.body.append(frame);
        }),
    ),
  ).toEqual({ name: 'PopupBlockedError', message: 'Allow popups or open OpenRouter in this tab.' });
});
