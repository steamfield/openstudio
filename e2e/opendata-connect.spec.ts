/** OpenData handoff across a real external redirect and built callback page. */
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { downloadBackupZip } from './support/backup';
import { downloadProject } from './support/documentMenu';
import { folderOf } from './support/embed';
import { downloadOf, textOf } from './support/fixtures';
import { openLibrary } from './support/library';
import { exportAs } from './support/publish';
import { pauseTimers } from './support/tabs';

const key = `od_live_${'a1B2c3D4'.repeat(4)}`;
const email = 'author@example.com';
const dataset = { provider: 'hud', slug: 'fair-market-rents', name: 'HUD Fair Market Rents' };

test.describe('Same-tab redirect boundary: external connect page, built callback and chart reload', () => {
  test('waits for Send after a blocked popup and one code exchange', async ({
    page,
  }) => {
    const exchanges: Array<{ code: string; code_verifier: string }> = [];
    const queries: unknown[] = [];
    await page.addInitScript(() => {
      window.open = () => null;
    });
    await page.route('https://api.tryopendata.ai/v1/discover/batch', (route) =>
      route.fulfill({ json: { datasets: [dataset], join_hints: [] } }),
    );
    await page.route('https://tryopendata.ai/connect?**', async (route) => {
      const url = new URL(route.request().url());
      const callback = new URL(url.searchParams.get('callback_url') ?? '');
      callback.search = new URLSearchParams({
        code: 'single-use-code',
        state: url.searchParams.get('state') ?? '',
      }).toString();
      await route.fulfill({ status: 302, headers: { location: callback.href } });
    });
    await page.route('https://api.tryopendata.ai/v1/auth/app-keys', (route) => {
      exchanges.push(route.request().postDataJSON());
      return route.fulfill({
        status: 201,
        json: { key, email, expires_at: '2027-03-01T00:00:00Z' },
      });
    });
    await page.route('https://api.tryopendata.ai/v1/query', (route) => {
      queries.push({
        authorization: route.request().headers().authorization,
        body: route.request().postDataJSON(),
      });
      return route.fulfill({
        json: {
          columns: ['State', 'Rent'],
          types: ['VARCHAR', 'DOUBLE'],
          rows: [
            ['Illinois', 1200],
            ['Iowa', 900],
          ],
          row_count: 2,
          truncated: false,
          warnings: [],
        },
      });
    });
    let modelTurn = 0;
    await page.route('http://localhost:11434/v1/**', (route) => {
      if (route.request().method() === 'GET')
        return route.fulfill({ json: { data: [{ id: 'test-model' }] } });
      const delta =
        modelTurn++ === 0
          ? {
              role: 'assistant',
              tool_calls: [
                {
                  index: 0,
                  id: 'proposal',
                  type: 'function',
                  function: {
                    name: 'propose_data',
                    arguments: JSON.stringify({
                      sql: 'SELECT State, Rent FROM "hud/fair-market-rents" WHERE Rent > ? LIMIT 10',
                      params: [815],
                      title: 'Rent by state',
                      description: 'Rent in each state.',
                      dataset: 'hud/fair-market-rents',
                    }),
                  },
                },
              ],
            }
          : { role: 'assistant', content: 'The data plan is ready.' };
      return route.fulfill({
        contentType: 'text/event-stream',
        body: `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: modelTurn === 1 ? 'tool_calls' : 'stop' }] })}\n\ndata: [DONE]\n\n`,
      });
    });
    await page.goto('./#/new/find');
    await page
      .getByRole('textbox', { name: 'Search public data', exact: true })
      .fill('rent by state');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page
      .getByRole('button', { name: 'Use this dataset', exact: true })
      .click();
    await expect(page).toHaveURL(/#\/chart\/[^/]+\/data$/);
    const chartUrl = page.url();
    const panel = page.getByRole('region', { name: 'Assistant', exact: true });
    await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
    await panel.getByRole('button', { name: 'Connect in this tab', exact: true }).click();
    await expect(page).toHaveURL(chartUrl);
    await expect(
      panel.getByText(`Connected as ${email}`, { exact: true }),
    ).toBeVisible();
    await panel.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
    await panel
      .getByRole('textbox', { name: 'Base URL', exact: true })
      .fill('http://localhost:11434/v1');
    await panel.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
    await panel.getByRole('button', { name: 'Connect', exact: true }).click();
    const composer = panel.getByRole('textbox', { name: 'Request', exact: true });
    await expect(composer).toHaveValue('rent by state');
    await expect(composer).toBeFocused();
    expect(modelTurn).toBe(0);
    expect(queries).toEqual([]);
    await panel.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(panel.getByRole('heading', { name: 'Rent by state', exact: true })).toBeVisible();
    expect(exchanges).toEqual([
      { code: 'single-use-code', code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) },
    ]);
    expect(queries).toEqual([
      {
        authorization: `Bearer ${key}`,
        body: {
          sql: 'SELECT State, Rent FROM "hud/fair-market-rents" WHERE Rent > ? LIMIT 10',
          params: [815],
          row_limit: 10000,
          response_format: 'columnar',
        },
      },
    ]);
    const saved = await page.evaluate(() => JSON.stringify(sessionStorage));
    expect(saved).not.toContain(key);
    expect(saved).not.toContain('single-use-code');
    expect(saved).not.toContain(exchanges[0].code_verifier);
    // An immediate reload used to lose the first import. The normal edit debounce cannot run.
    await pauseTimers(page);
    await panel.getByRole('button', { name: 'Use this data', exact: true }).click();
    await expect(page.getByRole('grid', { name: 'Data editor' })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => Object.fromEntries(Object.entries(sessionStorage))))
      .toEqual({});

    // Only the accepted result of this redirect should cross the reload into editable files.
    await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
    await page.clock.resume();
    await page.reload();
    await expect(page.getByRole('grid', { name: 'Data editor' })).toBeVisible();
    const project = await downloadProject(page);
    const url = 'https://tryopendata.ai/datasets/hud/fair-market-rents';
    expect(project.dataOrigin).toEqual({
      kind: 'opendata',
      title: 'Rent by state',
      sql: 'SELECT State, Rent FROM "hud/fair-market-rents" WHERE Rent > ? LIMIT 10',
      params: [815],
      datasets: ['hud/fair-market-rents'],
      retrievedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      url,
    });
    expect(JSON.stringify(project)).not.toContain(key);
    const credit = { text: 'HUD', href: url };
    expect(project.spec.chrome.source).toEqual(credit);
    expect(await textOf(await exportAs(page, 'csv'))).toBe('State,Rent\nIllinois,1200\nIowa,900');
    await page.getByRole('link', { name: /^Publish/ }).click();
    await page.getByRole('button', { name: 'Go to Embed', exact: true }).click();
    const { files, slug } = await folderOf(await downloadOf(page, () =>
      page.getByRole('button', { name: 'Download embed', exact: true }).click(),
    ));
    const html = files.get(`/${slug}/index.html`)?.toString('utf8') ?? '';
    const payload = /id="openstudio-chart">([\s\S]*?)<\/script>/.exec(html)?.[1];
    expect(JSON.parse(payload ?? '{}').spec.chrome.source).toEqual(credit);
    expect(html).not.toContain('SELECT State');
    expect(html).not.toContain('dataOrigin');
    expect(html).not.toContain(key);
    await openLibrary(page);
    const backup = await downloadBackupZip(page);
    const savedCharts = Object.values(unzipSync(backup.bytes)).map(bytes =>
      JSON.parse(Buffer.from(bytes).toString('utf8')),
    );
    expect(savedCharts.filter(chart => chart.dataOrigin)).toEqual([project]);
  });
});

// Boundary: the search page survives an external same-tab redirect and built callback.
test('a blocked search popup offers same-tab connection and returns to the current question', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.open = () => null;
  });
  const searches: unknown[] = [];
  await page.route('https://api.tryopendata.ai/v1/discover/batch', (route) => {
    searches.push(route.request().postDataJSON());
    return route.request().headers().authorization
      ? route.fulfill({ json: { datasets: [dataset], join_hints: [] } })
      : route.fulfill({ status: 429, json: { reason: 'signup_required' } });
  });
  await page.route('https://tryopendata.ai/connect?**', async (route) => {
    const url = new URL(route.request().url());
    const callback = new URL(url.searchParams.get('callback_url') ?? '');
    callback.search = new URLSearchParams({
      code: 'search-code',
      state: url.searchParams.get('state') ?? '',
    }).toString();
    await route.fulfill({ status: 302, headers: { location: callback.href } });
  });
  const exchanges: unknown[] = [];
  await page.route('https://api.tryopendata.ai/v1/auth/app-keys', (route) => {
    exchanges.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: { key, email } });
  });
  await page.goto('./#/new/find?q=rent%20by%20state');
  await page.getByRole('button', { name: 'Sign up free', exact: true }).click();
  const sameTab = page.getByRole('button', { name: 'Connect in this tab', exact: true });
  await expect(sameTab).toBeVisible();
  await sameTab.click();
  await expect(page.getByRole('option', { name: dataset.name, exact: true })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#/new/find?q=rent%20by%20state');
  await expect(
    page.getByRole('textbox', { name: 'Search public data', exact: true }),
  ).toHaveValue('rent by state');
  expect(searches).toEqual([
    { queries: ['rent by state'], limit_per_query: 10 },
    { queries: ['rent by state'], limit_per_query: 10 },
  ]);
  expect(exchanges).toEqual([
    { code: 'search-code', code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) },
  ]);
});

// Boundary: IndexedDB is shared by tabs. The question belongs only to the tab that chose the dataset.
test('only the originating tab can resume a draft after reloading', async ({ page, context }) => {
  await page.route('https://api.tryopendata.ai/v1/discover/batch', (route) =>
    route.fulfill({ json: { datasets: [dataset], join_hints: [] } }),
  );
  await page.goto('./#/new/find');
  const question = 'compare city rents with our internal budget';
  await page.getByRole('textbox', { name: 'Search public data', exact: true }).fill(question);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  const connect = page.getByRole('button', { name: 'Connect OpenData', exact: true });
  await expect(connect).toBeVisible();
  const chartUrl = page.url();
  await page.goto('./#/');
  await expect(page.getByRole('link', { name: dataset.name, exact: true })).toBeVisible();

  // window.open inherits a copy of sessionStorage, unlike an independent tab.
  const popup = context.waitForEvent('page');
  await page.evaluate((url) => { window.open(url); }, chartUrl);
  const other = await popup;
  await expect(other.getByRole('button', { name: 'Import data', exact: true })).toBeVisible();
  await expect(other.getByRole('link', { name: 'Search public data', exact: true })).toBeVisible();
  await expect(other.getByRole('button', { name: /^Resume/ })).toHaveCount(0);
  await expect(other.getByText(question, { exact: false })).toHaveCount(0);
  await expect(other.getByRole('button', { name: 'Download', exact: true })).toHaveCount(0);
  await other.close();

  await page.reload();
  await page.getByRole('link', { name: dataset.name, exact: true }).click();
  await expect(page).toHaveURL(chartUrl);
  await page.getByRole('button', { name: 'Resume search', exact: true }).click();
  await expect(connect).toBeVisible();
  await page.getByRole('button', { name: 'Import data', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Or paste data' })
    .fill('State,Rent\nIllinois,1200\nIowa,900');
  await page.getByRole('button', { name: 'Replace data', exact: true }).click();
  await expect(page.getByRole('grid', { name: 'Data editor' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => JSON.stringify(sessionStorage)))
    .not.toContain(question);
  await expect(page).toHaveURL(chartUrl);
});
