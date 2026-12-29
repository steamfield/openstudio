/** A finished review warns before reload. Edited instructions take precedence on the new page. */
import { expect, test } from '@playwright/test';

test('reload restores unsent edits ahead of the accepted request without sending', async ({
  page,
}) => {
  const dataset = { provider: 'hud', slug: 'fair-market-rents', name: 'HUD Fair Market Rents' };
  await page.route('https://api.tryopendata.ai/v1/discover/batch', (route) =>
    route.fulfill({ json: { datasets: [dataset], join_hints: [] } }),
  );
  await page.route('https://api.tryopendata.ai/v1/query', (route) =>
    route.fulfill({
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
    }),
  );
  const proposal = {
    sql: 'SELECT State, Rent FROM "hud/fair-market-rents"',
    params: [],
    title: 'Rent by state',
    description: 'Rent in each state.',
    dataset: 'hud/fair-market-rents',
  };
  let turns = 0;
  await page.route('http://localhost:11434/v1/**', (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { data: [{ id: 'test-model' }] } });
    const first = ++turns === 1;
    const delta = first
      ? {
          role: 'assistant',
          tool_calls: [
            {
              index: 0,
              id: 'proposal',
              type: 'function',
              function: { name: 'propose_data', arguments: JSON.stringify(proposal) },
            },
          ],
        }
      : { role: 'assistant', content: 'Ready.' };
    return route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: first ? 'tool_calls' : 'stop' }] })}\n\ndata: [DONE]\n\n`,
    });
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('./#/new/find');
  const question = 'Rent by state with dollar labels';
  await page.getByRole('textbox', { name: 'Search public data' }).fill(question);
  await button('Search').click();
  await button('Use this dataset').click();
  await button('Paste a key instead').click();
  await page.getByLabel('OpenData key', { exact: true }).fill('od_live_' + 'a1B2c3D4'.repeat(4));
  await button('Use this key').click();
  async function connect() {
    await button('Use an endpoint').click();
    await page.getByRole('textbox', { name: 'Base URL' }).fill('http://localhost:11434/v1');
    await page.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
    await button('Connect').click();
  }
  await connect();
  const request = page.getByRole('textbox', { name: 'Request', exact: true });
  await expect(request).toHaveValue(question);
  await button('Send').click();
  await expect(button('Use this data')).toBeEnabled();
  const dialog = page.waitForEvent('dialog');
  const reload = page.evaluate(() => location.reload());
  const warning = await dialog;
  expect(warning.type()).toBe('beforeunload');
  await warning.dismiss();
  await reload;
  await button('Use this data').click();
  await expect(request).toHaveValue(question);
  await request.fill('An unsent change');
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
  await page.reload();
  await button('Assistant').click();
  await expect(
    page.getByText('This request may include work already done.', { exact: true }),
  ).toBeVisible();
  await expect(request).toHaveValue('An unsent change');
  await button('Use saved request').click();
  await expect(request).toHaveValue(question);
  await expect(
    page.getByRole('log').getByText('Data changed: 0 rows to 2 rows.', { exact: true }),
  ).toBeVisible();
  expect(turns).toBe(2);
  await button('Clear').click();
  await expect(request).toHaveValue('');
  await connect();
  await request.fill('An ordinary draft');
  await page.reload();
  await button('Assistant').click();
  await expect(request).toHaveValue('An ordinary draft');
  expect(turns).toBe(2);
});
