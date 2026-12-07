/** D6's real-editor setup for W4. Only the external catalog and model endpoints are recorded. */
import { expect, type Locator, type Page } from '@playwright/test';
import type { DemoChapter, DemoStep } from '../../apps/site/src/demo/authoring';
import {
  DATASET,
  PROPOSAL,
  QUERY,
  REQUEST,
  RESULT,
} from '../../apps/site/src/docs-demos/add-data/find-public-data/fixture';
import recording from '../../apps/site/src/docs-demos/add-data/find-public-data/opendata-response.json' with {
  type: 'json',
};

const MODEL_BASE = 'http://localhost:11434/v1';
const datasetJson = {
  ...recording.detail.meta,
  ...recording.search.results[0],
  temporal_granularity: DATASET.temporalGranularity,
  geographic_scope: DATASET.geographicScope,
  columns: DATASET.columns.map(({ name, type, sampleValues }) => ({
    name,
    type,
    sample_values: sampleValues,
  })),
  known_limitations: DATASET.limitations,
};
/** OpenAI-compatible wire frames, matching the editor's find-data tests. */
function modelReply(tool?: { name: string; input: unknown }) {
  const frame = (delta: unknown, finish_reason: string | null) =>
    `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
  return tool
    ? frame(
        {
          role: 'assistant',
          tool_calls: [
            {
              index: 0,
              id: `call-${tool.name}`,
              type: 'function',
              function: { name: tool.name, arguments: JSON.stringify(tool.input) },
            },
          ],
        },
        null,
      ) +
        frame({}, 'tool_calls') +
        'data: [DONE]\n\n'
    : frame({ role: 'assistant', content: 'The data plan is ready.' }, null) +
        frame({}, 'stop') +
        'data: [DONE]\n\n';
}
export async function seedFindPublicData(page: Page, chapter: DemoChapter): Promise<void> {
  await page.route('https://api.tryopendata.ai/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const body =
      pathname === '/v1/discover/batch'
        ? { datasets: [datasetJson], join_hints: [] }
        : pathname === '/v1/query'
          ? {
              ...RESULT,
              types: ['BIGINT', 'VARCHAR', 'DOUBLE'],
              row_count: RESULT.rows.length,
              truncated: false,
              warnings: [],
            }
          : pathname.endsWith('/meta')
            ? { ...datasetJson, available_views: [] }
            : undefined;
    if (body === undefined)
      throw new Error(`W4 has no recorded OpenData response for ${pathname}.`);
    await route.fulfill({ json: body });
  });
  let turn = 0;
  await page.route(`${MODEL_BASE}/**`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { data: [{ id: 'docs-model' }] } });
      return;
    }
    const tools = [
      {
        name: 'preview_query',
        input: { sql: PROPOSAL.sql, params: [], description: 'World energy shares, 2015 to 2024.' },
      },
      { name: 'propose_data', input: PROPOSAL },
    ];
    await route.fulfill({ contentType: 'text/event-stream', body: modelReply(tools[turn++]) });
  });
  const { screen, query } = chapter.checkpoint.ui ?? {};
  if (screen === 'search') {
    await page.goto('./#/new');
    await page.getByRole('textbox', { name: 'Search public data', exact: true }).fill(query ?? '');
    return;
  }
  await page.goto(`./#/new/find?q=${encodeURIComponent(QUERY)}`);
  await expect(page.getByRole('option', { name: DATASET.name, exact: true })).toBeVisible();
  if (screen !== 'assistant') return;
  await page.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  await page.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'OpenData key', exact: true })
    .fill(`od_live_${'a1B2c3D4'.repeat(4)}`);
  await page.getByRole('button', { name: 'Use this key', exact: true }).click();
  await page.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await page.getByRole('textbox', { name: 'Base URL', exact: true }).fill(MODEL_BASE);
  await page.getByRole('textbox', { name: 'Model', exact: true }).fill('docs-model');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const request = page.getByRole('textbox', { name: 'Request', exact: true });
  await expect(request).toBeEnabled();
  if (chapter.checkpoint.ui?.transcript === 'shown') {
    await request.fill(REQUEST);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Use this data', exact: true })).toBeEnabled();
  }
}
/** After Send, wait for the recorded proposal before the next chapter target is checked. */
export async function performFindPublicData(
  page: Page,
  step: DemoStep,
  locator: Locator,
): Promise<boolean> {
  if (step.kind !== 'click' || step.target.name !== 'Send') return false;
  await locator.first().click();
  await expect(page.getByRole('button', { name: 'Use this data', exact: true })).toBeEnabled();
  return true;
}
