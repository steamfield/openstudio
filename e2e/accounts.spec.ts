/** Accounts boundaries over the built editor, real sessions and the shared server library. */
import { createServer } from "node:http";
import type { Page } from '@playwright/test';
import { expect, test } from './support/accounts';
import { createLibraryChart, createSampleChart, libraryChart, openExamples, renameOpenChart, SAMPLE_TITLE } from './support/library';
import { commitRenameWithoutSaveWait, expectChartTitle } from './support/tabs';

// Boundary: real redirects and cookies preserve a chart hash through the sign-in form.
test('signing in returns to the requested chart with its full hash', async ({
  page, context, browser, accounts,
}) => {
  await accounts.signIn(context, accounts.accounts.admin.email);
  await createSampleChart(page);
  await openExamples(page);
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
  await createSampleChart(page);
  await createLibraryChart(page, 'District enrollment', 'Year,Students\n2025,130\n2026,149');
  await expectChartTitle(page, 'District enrollment');
  const member = await browser.newContext();
  try {
    await accounts.signIn(member, accounts.accounts.member.email);
    const library = await member.newPage();
    const connected = library.waitForResponse((response) =>
      new URL(response.url()).pathname === '/_studio/v1/events' && response.status() === 200,
    );
    await library.goto(`${accounts.origin}/#/examples`);
    await connected;
    await expect(library.getByRole('link', { name: 'Created by me' })).toBeVisible();
    await expect(library.getByText('No examples yet', { exact: true })).toBeVisible();
    await library.getByRole('link', { name: 'All charts', exact: true }).click();
    const titles = library.getByRole('list', { name: 'Charts', exact: true }).getByRole('link');
    await expect(titles).toHaveText(['District enrollment']);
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

// Boundary: real sign-out clears the page's session cookies and refuses its next editor save.
test('signing Ada out refuses the next editor save and shows the signed-out notice', async ({
  page, context, accounts,
}) => {
  await accounts.signIn(context, accounts.accounts.admin.email);
  await createSampleChart(page);
  await openExamples(page);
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
  const notice = page.getByRole('region', { name: 'Notification', exact: true });
  await expect(notice.getByRole('status')).toHaveText(
    'Signed outYour edits are kept in this tab. Sign in again in a new tab, and they save here.Sign in',
  );
  await expect(notice.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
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

async function typeAssistantDraft(page: Page, text: string) {
  await createSampleChart(page);
  await page.route('http://localhost:11434/v1/models', (route) =>
    route.fulfill({ json: { data: [{ id: 'test-model' }] } }),
  );
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  await page.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await page.getByRole('textbox', { name: 'Base URL' }).fill('http://localhost:11434/v1');
  await page.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByRole('textbox', { name: 'Request', exact: true }).fill(text);
}

function keptRequests(page: Page) {
  return page.evaluate(() =>
    Object.entries(sessionStorage)
      .filter(([key]) =>
        key.startsWith('openstudio-assistant-draft:') ||
        key.startsWith('openstudio-opendata-pending:') ||
        key === 'openstudio-opendata-resume' ||
        key === 'openstudio-openrouter-find-data',
      )
      .map(([, value]) => {
        const entry = JSON.parse(value);
        return entry.ordinary ?? entry.request?.question ?? entry;
      })
      .sort(),
  );
}

// Boundary: another tab can change the signed-in member while this tab keeps its private storage.
for (const exit of ['Sign out', 'Session replacement'] as const) {
  test(`${exit} removes a private data search while leaving the shared draft for the next member`, async ({
    page, context, accounts,
  }) => {
    await accounts.signIn(context, accounts.accounts.admin.email);
    const dataset = { provider: 'hud', slug: 'fair-market-rents', name: 'HUD Fair Market Rents' };
    await page.route('https://api.tryopendata.ai/v1/discover/batch', (route) =>
      route.fulfill({ json: { datasets: [dataset], join_hints: [] } }),
    );
    await page.goto('/#/new/find');
    const question = 'Rent estimates for an unpublished story';
    await page.getByRole('textbox', { name: 'Search public data', exact: true }).fill(question);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('button', { name: 'Use this dataset', exact: true }).click();
    await expect(page).toHaveURL(/#\/chart\/[^/]+\/data$/);
    const draft = page.url();
    // The chart exists before the editor consumes the opening handoff. Reload the active search.
    await expect(page.getByRole('button', { name: 'Connect OpenData', exact: true })).toBeVisible();
    const stored = () => page.evaluate(() => JSON.stringify(sessionStorage));
    await expect.poll(stored).toContain(question);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Resume search', exact: true })).toBeVisible();
    if (exit === 'Sign out') {
      const ordinary = 'Check this unpublished title';
      await typeAssistantDraft(page, ordinary);
      await expect.poll(() => keptRequests(page)).toEqual([ordinary, question]);
    }
    await page.goto('/#/');
    if (exit === 'Sign out') {
      await page.getByRole('button', { name: 'Ada', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click();
      await expect(page).toHaveURL(`${accounts.origin}/sign-in`);
      expect(await stored()).not.toContain(question);
      expect(await keptRequests(page)).toEqual([]);
    } else {
      await context.clearCookies();
    }
    await accounts.signIn(context, accounts.accounts.member.email);
    if (exit === 'Sign out') await page.goto('/#/');
    else await page.reload();
    await expect(page.getByRole('button', { name: 'Bea', exact: true })).toBeVisible();
    expect(await stored()).not.toContain(question);
    await page.goto(draft);
    await expect(page.getByRole('link', { name: 'Search public data', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resume search', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Import data', exact: true })).toBeVisible();
  });
}

// Boundary: the actual public loader and module run in a sandbox on a different origin.
test('a published chart draws and resizes inside an article without a member session', async ({
  page, browser, context, accounts,
}) => {
  await accounts.signIn(context, accounts.accounts.admin.email);
  const id = await createSampleChart(page);
  await page.goto(`${accounts.origin}/#/chart/${id}/publish`);
  await page.getByRole('button', { name: 'Publish chart', exact: true }).click();
  const code = page.getByRole('region', { name: 'Embed code', exact: true });
  await expect(code).toContainText('data-openstudio');
  const snippet = await code.textContent();
  const article = createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(`<!doctype html><style>body{margin:0}</style><article>${snippet}</article>`);
  });
  const visitor = await browser.newContext({ viewport: { width: 540, height: 800 } });
  try {
    await new Promise<void>((resolve,reject) => {
      article.on('error',reject);
      article.listen(0,'127.0.0.1',resolve);
    });
    const address = article.address();
    if (!address || typeof address === 'string') throw new Error('Missing article port');
    const reader = await visitor.newPage();
    await reader.goto(`http://127.0.0.1:${address.port}/`);
    const frame = reader.frameLocator('iframe');
    await expect(frame.getByText(SAMPLE_TITLE, {exact:true}).first()).toBeVisible();
    const chart = frame.locator('#openstudio-embed svg').first();
    await expect(chart).toBeVisible();
    expect(await chart.evaluate(() => self.origin)).toBe('null');
    await expect(reader.locator('iframe')).toHaveCSS('width','540px');
    await reader.setViewportSize({width:360,height:800});
    await expect(reader.locator('iframe')).toHaveCSS('width','360px');
    await expect.poll(() => chart.evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(360);
    await expect(frame.getByText('Made with OpenStudio')).toBeVisible();
  } finally {
    await visitor.close();
    article.close();
  }
});

// A real origin change must keep already published pages usable under the new sandbox policy.
test('View published chart draws the saved version after the server moves', async ({
  page, context, accounts,
}) => {
  const admin = accounts.accounts.admin.email;
  await accounts.signIn(context, admin);
  const id = await createSampleChart(page);
  const path = `/#/chart/${id}/publish`;
  await page.goto(accounts.origin + path);
  await page.getByRole('button', { name: 'Publish chart', exact: true }).click();
  const view = page.getByRole('link', { name: 'View published chart', exact: true });
  await expect(view).toBeVisible();
  const published = new URL(await view.evaluate((link: HTMLAnchorElement) => link.href));
  await page.goto('about:blank');
  await accounts.restart({ publicUrl: 'localhost' });
  await accounts.signIn(context, admin);
  await page.goto(accounts.publicOrigin + '/#/admin/system');
  await expect(page.getByRole('region', { name: 'Address', exact: true })).toHaveText(
    `AddressThe configured public URL comes from OPENSTUDIO_PUBLIC_URL.Configured${accounts.publicOrigin}In use by this page${accounts.publicOrigin}Same as configured.`,
  );
  await page.goto(accounts.publicOrigin + path);
  const moved = accounts.publicOrigin + published.pathname;
  await expect(view).toHaveAttribute('href', moved);
  const popup = page.waitForEvent('popup');
  await view.click();
  const reader = await popup;
  await expect(reader).toHaveURL(moved);
  await expect(reader.getByText(SAMPLE_TITLE, { exact: true }).first()).toBeVisible();
  await expect(reader.getByRole('img', { name: /chart showing/ }).first()).toBeVisible();
  expect(await reader.evaluate(() => self.origin)).toBe('null');
});
