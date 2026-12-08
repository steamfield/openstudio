/** Accounts boundaries over the built editor, real sessions and the shared server library. */
import type { Page } from '@playwright/test';
import { expect, test } from './support/accounts';
import { libraryChart, openLibrary, renameOpenChart } from './support/library';
import { commitRenameWithoutSaveWait, expectChartTitle } from './support/tabs';

const SAMPLE_TITLE = 'Amazon pulls away from its peers';

// Boundary: real redirects and cookies preserve a chart hash through the sign-in form.
test('signing in returns to the requested chart with its full hash', async ({
  page, context, browser, accounts,
}) => {
  await accounts.signIn(context, accounts.accounts.admin.email);
  await openLibrary(page);
  const hash = await libraryChart(page, SAMPLE_TITLE).getAttribute('href');
  if (!hash) throw new Error('The library chart has no editor link.');
  const signedOut = await browser.newContext();
  try {
    const visitor = await signedOut.newPage();
    await visitor.goto(`${accounts.origin}/${hash}`);
    await expect(visitor).toHaveURL(`${accounts.origin}/sign-in${hash}`);
    await visitor.getByLabel('Email', { exact: true }).fill(accounts.accounts.admin.email);
    await visitor.getByLabel('Password', { exact: true }).fill(accounts.accounts.admin.password);
    await visitor.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(visitor).toHaveURL(`${accounts.origin}/${hash}`);
    await expectChartTitle(visitor, SAMPLE_TITLE);
    await expect(visitor.getByRole('banner').getByRole('status')).toHaveText('Saved');
  } finally {
    await signedOut.close();
  }
});

// Boundary: two members in independent contexts receive library updates through server events.
test('Bea sees Ada edit a title without reloading the library', async ({
  page, context, browser, accounts,
}) => {
  await accounts.signIn(context, accounts.accounts.admin.email);
  await openLibrary(page);
  await libraryChart(page, SAMPLE_TITLE).click();
  const member = await browser.newContext();
  try {
    await accounts.signIn(member, accounts.accounts.member.email);
    const library = await member.newPage();
    const connected = library.waitForResponse((response) =>
      new URL(response.url()).pathname === '/_studio/v1/events' && response.status() === 200,
    );
    await library.goto(`${accounts.origin}/#/`);
    const titles = library.getByRole('list', { name: 'Charts', exact: true }).getByRole('link');
    await expect(titles).toHaveText([SAMPLE_TITLE]);
    await connected;
    const navigations: string[] = [];
    library.on('framenavigated', (frame) => {
      if (frame === library.mainFrame()) navigations.push(frame.url());
    });
    await renameOpenChart(page, 'Updated by Ada');
    await expect(titles).toHaveText(['Updated by Ada']);
    expect(navigations).toEqual([]);
  } finally {
    await member.close();
  }
});

// Boundary: a member's session against the real server cannot purge a deleted chart.
test('Bea cannot purge deleted charts and the full deleted list stays intact', async ({
  page, context, accounts,
}) => {
  await accounts.signIn(context, accounts.accounts.member.email);
  await openLibrary(page);
  const headers = await writeHeaders(page, accounts.origin);
  const listed = await page.request.get('/_studio/v1/charts');
  expect(listed.status()).toBe(200);
  const { charts: [chart], misnamed } = await listed.json();
  expect(misnamed).toEqual([]);
  const deletedAt = Date.now();
  const deleted = await page.request.delete(`/_studio/v1/charts/${chart.id}?at=${deletedAt}`, {
    headers,
  });
  expect(deleted.status()).toBe(204);
  expect(await deleted.text()).toBe('');
  const expected = {
    charts: [{ ...chart, revision: chart.revision + 1, deletedAt }], misnamed: [],
  };
  const before = await page.request.get('/_studio/v1/charts?includeDeleted=1');
  expect(before.status()).toBe(200);
  expect(await before.json()).toEqual(expected);
  const refused = await page.request.post('/_studio/v1/purge', {
    headers: { ...headers, 'X-Request-Id': 'member-purge' },
    data: { before: deletedAt + 1 },
  });
  expect(refused.status()).toBe(403);
  expect(await refused.json()).toEqual({
    error: {
      code: 'forbidden', message: 'Only admins can purge deleted charts.', requestId: 'member-purge',
    },
  });
  const after = await page.request.get('/_studio/v1/charts?includeDeleted=1');
  expect(after.status()).toBe(200);
  expect(await after.json()).toEqual(expected);
});

// Boundary: real sign-out clears the page's session cookies and refuses its next editor save.
test('signing Ada out refuses the next editor save and shows the signed-out notice', async ({
  page, context, accounts,
}) => {
  await accounts.signIn(context, accounts.accounts.admin.email);
  await openLibrary(page);
  await libraryChart(page, SAMPLE_TITLE).click();
  await expectChartTitle(page, SAMPLE_TITLE);
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
  const signedOut = await page.request.post('/sign-out', {
    headers: { Origin: accounts.origin }, maxRedirects: 0,
  });
  expect(signedOut.status()).toBe(303);
  expect(signedOut.headers().location).toBe('/sign-in');
  const save = page.waitForResponse((response) =>
    response.request().method() === 'GET' &&
    new URL(response.url()).pathname.endsWith('/meta'),
  );
  await commitRenameWithoutSaveWait(page, 'Kept after signing out');
  expect((await save).status()).toBe(401);
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Not saved');
  const notice = page.getByRole('region', { name: 'Notification' });
  await expect(notice).toContainText('Signed out');
  await expect(notice).toContainText(
    'Your edits are kept in this tab. Sign in again in a new tab, and they save here.',
  );
  await expect(notice.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
  const refused = await page.request.get('/_studio/v1/charts', {
    headers: { 'X-Request-Id': 'signed-out-library' },
  });
  expect(refused.status()).toBe(401);
  expect(await refused.json()).toEqual({
    error: {
      code: 'signed_out', message: 'Signed out. Sign in again to save.',
      requestId: 'signed-out-library',
    },
  });
});

/** Reads the served page's CSRF tag for requests sharing its real session cookies.
 * @throws Browser or parse errors when the accounts page has no valid tag.
 */
async function writeHeaders(page: Page, origin: string): Promise<Record<string, string>> {
  const token = await page.evaluate(() => {
    const tag = document.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]');
    if (!tag) throw new Error('The accounts editor has no server tag.');
    return JSON.parse(tag.content).token;
  });
  return { Origin: origin, 'X-OpenStudio-Token': token };
}
