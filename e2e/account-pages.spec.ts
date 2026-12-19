/** Native account forms and their inline scripts across real server navigations. */
import type { Page } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from './support/accounts';

// Boundary: a native form captures its fields before disabling them and navigating to the editor.
test('setup disables every field and announces account creation before the redirect', async ({
  page,
  accounts,
}) => {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-page-setup-'));
  let release = () => {};
  try {
    await accounts.restart({ folder });
    const code = (await readFile(join(folder, '.openstudio/setup-code'), 'utf8')).trim();
    await page.goto(`${accounts.origin}/setup`);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check('16px "Newsreader Variable"'))).toBe(
      true,
    );
    await page.getByLabel('Setup code', { exact: true }).fill(code);
    await page.getByLabel('Your name', { exact: true }).fill('Ada');
    await page.getByLabel('Email', { exact: true }).fill(accounts.accounts.admin.email);
    await page.getByLabel('Password', { exact: true }).fill(accounts.accounts.admin.password);
    await page.getByLabel('Workspace name', { exact: true }).fill('Metro Desk');
    const { snapshot } = await observeSetupSubmission(page);
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let posted = () => {};
    const pending = new Promise<void>((resolve) => {
      posted = resolve;
    });
    await page.route('**/setup', async (route) => {
      if (route.request().method() === 'POST') {
        posted();
        await gate;
      }
      await route.continue();
    });
    const submit = page.getByRole('button', { name: 'Create admin account', exact: true }).click();
    await pending;
    expect(await snapshot).toEqual({
      fields: [true, true, true, true, true],
      button: true,
      status: 'Creating your account',
      statusVisible: true,
    });
    release();
    await submit;
    await expect(page).toHaveURL(`${accounts.origin}/`);
    await expect(page.getByRole('heading', { name: 'Make your first chart', exact: true })).toBeVisible();
  } finally {
    release();
    await accounts.stop();
    await rm(folder, { recursive: true, force: true });
  }
});

// Boundary: server pacing survives a form navigation; the inline timer releases the native button.
test('sign-in counts down the password wait and enables signing in at zero', async ({
  page,
  accounts,
  playwright,
}) => {
  await page.clock.install();
  await page.clock.pauseAt(new Date());
  await page.goto(`${accounts.origin}/sign-in`);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('16px "Newsreader Variable"'))).toBe(true);
  const credentials = accounts.accounts.admin;
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.getByLabel('Email', { exact: true }).fill(credentials.email);
    await page.getByLabel('Password', { exact: true }).fill('wrong password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Wrong email or passwordCheck both and try again.',
    );
  }
  const button = page.getByRole('button', { name: 'Sign in', exact: true });
  await expect(button).toBeDisabled();
  await expect(page.getByRole('status')).toHaveText('Try again in 0:05');
  // The browser clock is held; wait on the independent server's real authentication boundary.
  const probe = await playwright.request.newContext();
  try {
    await expect
      .poll(
        async () => {
          const response = await probe.post(`${accounts.origin}/sign-in`, {
            headers: { Origin: accounts.origin },
            form: credentials,
            maxRedirects: 0,
          });
          return response.status();
        },
        { timeout: 10_000 },
      )
      .toBe(303);
  } finally {
    await probe.dispose();
  }
  await page.clock.runFor(5000);
  await expect(button).toBeEnabled();
  await expect(page.getByRole('status')).toHaveText('');
  await page.getByLabel('Password', { exact: true }).fill(credentials.password);
  await button.click();
  await expect(page).toHaveURL(`${accounts.origin}/`);
});

/** Captures the native form's visible state before navigation replaces its document.
 * @throws Browser errors when the controls or submission listener cannot be reached.
 */
async function observeSetupSubmission(page: Page) {
  const controls = await Promise.all(
    ['Setup code', 'Your name', 'Email', 'Password', 'Workspace name'].map((label) =>
      page.getByLabel(label, { exact: true }).elementHandle(),
    ),
  );
  const button = await page
    .getByRole('button', { name: 'Create admin account', exact: true })
    .elementHandle();
  const status = await page.getByRole('status', { includeHidden: true }).elementHandle();
  let record = (_snapshot: unknown) => {};
  const submittedState = new Promise<unknown>((resolve) => {
    record = resolve;
  });
  await page.exposeFunction('recordAccountSubmission', (snapshot: unknown) => record(snapshot));
  await page.evaluate(
    ({ controls, button, status }) => {
      button?.closest('form')?.addEventListener(
        'formdata',
        () => {
          Reflect.get(
            globalThis,
            'recordAccountSubmission',
          )({
            fields: controls.map((control) => control?.matches(':disabled')),
            button: button?.matches(':disabled'),
            status: status?.textContent,
            statusVisible: status?.checkVisibility(),
          });
        },
        { once: true },
      );
    },
    { controls, button, status },
  );
  return { snapshot: submittedState };
}
