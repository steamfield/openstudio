/** Pins coordinator resets and cancellation through the real editor and provider boundaries. */
import candidates from '@openstudio/assistant/test/recordings/openai/session-candidates.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import {
  connectEndpoint,
  forgetProvider,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import {
  buildFindDataChart,
  DATASET,
  findDataKeys,
  proposalAnswers,
  RESULT,
  sendFindData,
  stubFindDataModel,
} from '../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { renderStudio } from '../test/studio';
import { preview, readDocument } from '../test/visualize-step';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

it('accepting public data clears the selected chart part from the composer', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const useData = studio.getByRole('button', { name: 'Use this data', exact: true });
  await expect.element(useData).toBeEnabled();
  // A point chart on the placeholder row keeps the data request and permits title selection.
  const table = await readDocument(studio);
  const identity = Object.keys(table.fields ?? {})[0];
  await studio
    .getByRole('banner')
    .getByRole('button', { name: /, document menu$/ })
    .click();
  await studio.getByRole('button', { name: 'View JSON', exact: true }).click();
  const json = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  await json.getByRole('textbox', { name: 'JSON spec', exact: true }).fill(
    JSON.stringify({
      mark: 'point',
      data: table.data,
      fields: table.fields,
      chrome: table.chrome,
      encoding: {
        x: { field: identity, type: 'nominal' },
        y: { field: identity, type: 'nominal' },
      },
    }),
  );
  await json.getByRole('button', { name: 'Apply document', exact: true }).click();
  await expect.element(json).not.toBeInTheDocument();
  await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
  await preview(studio).getByText(DATASET.name, { exact: true }).click();
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect.element(composer.getByText('Selected the title', { exact: true })).toBeVisible();
  await useData.click();
  await expect
    .element(studio.getByRole('link', { name: 'Data', exact: true }))
    .toHaveAttribute('aria-current', 'step');
  await expect
    .element(composer.getByText('Selected the title', { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('');
  await expect
    .element(studio.getByRole('grid', { name: 'Data editor', exact: true }))
    .toBeVisible();
});

it('disconnect keeps only candidates finished before the late provider response', async () => {
  await findDataKeys({ model: false, openData: false });
  const held = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const original = globalThis.fetch;
  let turn = 0;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    const index = turn++;
    if (index === 1) {
      held.resolve();
      await release.promise;
    }
    const exchange = candidates.exchanges[index];
    if (!exchange) throw new Error('No recorded candidate response remains.');
    // The provider may return its answer after cancellation, so the session must reject it.
    return sseResponse(
      exchange.events.map(({ frame }) => frame),
      exchange.status,
    );
  });
  onTestFinished(() => {
    release.resolve();
    vi.unstubAllGlobals();
  });
  const studio = await renderStudio({ hash: '#/data' });
  await connectEndpoint(studio);
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill('Compare revenue');
  await studio.getByRole('button', { name: 'Suggest charts', exact: true }).click();
  await held.promise;
  const choices = studio.getByRole('group', { name: 'Suggested charts', exact: true });
  const labels = () =>
    choices
      .getByRole('button')
      .elements()
      .map((button) => button.textContent);
  await expect.poll(labels).toEqual(['Revenue by companyCompares each company']);
  await forgetProvider(studio);
  release.resolve();
  await expect
    .element(studio.getByRole('button', { name: 'Clear suggestions', exact: true }))
    .toBeEnabled();
  await expect
    .element(studio.getByRole('button', { name: 'Use an endpoint', exact: true }))
    .toBeVisible();
  expect(labels()).toEqual(['Revenue by companyCompares each company']);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});
