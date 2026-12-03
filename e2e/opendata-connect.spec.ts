/** OpenData handoff across a real external redirect and built callback page. */
import { expect, test } from '@playwright/test';

const key = `od_live_${'a1B2c3D4'.repeat(4)}`;
const email = 'author@example.com';
const dataset = { provider: 'hud', slug: 'fair-market-rents', name: 'HUD Fair Market Rents' };

test.describe('Same-tab redirect boundary: external connect page, built callback and chart reload', () => {
  test('waits for Send after a blocked popup and one code exchange', async ({
    page,
  }) => {
    const exchanges: unknown[] = [];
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
                      sql: 'SELECT State, Rent FROM "hud/fair-market-rents" LIMIT 10',
                      params: [],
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
    await page.goto('./#/new');
    await page
      .getByRole('textbox', { name: 'Search public data', exact: true })
      .fill('rent by state');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page
      .getByRole('button', { name: 'Build a chart with the assistant', exact: true })
      .click();
    await expect(page).toHaveURL(/#\/chart\/[^/]+\/data$/);
    const chartUrl = page.url();
    const panel = page.getByRole('region', { name: 'Assistant', exact: true });
    await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
    await panel.getByRole('button', { name: 'Connect in this tab', exact: true }).click();
    await expect(page).toHaveURL(chartUrl);
    await expect(
      panel.getByText(`Connected to OpenData as ${email}`, { exact: true }),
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
          sql: 'SELECT State, Rent FROM "hud/fair-market-rents" LIMIT 10',
          params: [],
          row_limit: 10000,
          response_format: 'columnar',
        },
      },
    ]);
    expect(await page.evaluate(() => Object.fromEntries(Object.entries(sessionStorage)))).toEqual(
      {},
    );
  });
});
