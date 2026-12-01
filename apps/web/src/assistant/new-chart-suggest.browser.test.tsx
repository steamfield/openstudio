/** Drives Data-step suggestions through the real editor and recorded provider streams. */

import length from '@openstudio/assistant/test/recordings/openai/length.json';
import candidates from '@openstudio/assistant/test/recordings/openai/session-candidates.json';
import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { applyOperations } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { newProject } from '@openstudio/core/project';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import { afterEach, expect, it, vi } from 'vitest';
import { openStore } from '../store/open-store';
import { holdChartLock } from '../test/chart-lock';
import { renderStudio } from '../test/studio';
import { readDocument, type Studio } from '../test/visualize-step';
import { announceKeyChange } from './key-present';
import { forgetKey } from './keys/vault';

const HEADING = 'Describe what you want to show';
const REQUEST = 'Show how revenue compares across companies';
const TITLES = ['Revenue by company', 'Revenue trend', 'Revenue by firm'];
const CAPTIONS = ['Compares each company', 'Shows the change over time', 'Names each firm'];
const FIRST_CALLS: OperationCall[] = [
  { name: 'text.set', input: { key: 'title', text: TITLES[0] } },
  {
    name: 'chartType.choose',
    input: {
      type: 'stacked-area',
      assignment: { labels: ['year'], values: ['revenue'], groupBy: ['company'] },
    },
  },
];

afterEach(async () => {
  await forgetKey('custom');
  announceKeyChange(false);
  vi.restoreAllMocks();
});

function provider(exchanges: readonly RecordedExchange[] = candidates.exchanges, holdAt = -1) {
  const original = globalThis.fetch;
  let turn = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    const current = turn++;
    if (current === holdAt) {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          request.signal.addEventListener('abort', () => controller.error(request.signal.reason), {
            once: true,
          });
        },
      });
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
    }
    const exchange = exchanges[current];
    if (!exchange) throw new Error('No recorded candidate response remains.');
    return sseResponse(
      exchange.events.map(({ frame }) => frame),
      exchange.status,
      request.signal,
    );
  });
}

async function connect(studio: Studio) {
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://localhost:11434/v1');
  await studio.getByLabelText('Key, if it needs one', { exact: true }).fill('FAKE-5B-TEST-KEY');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
}

async function suggest(studio: Studio) {
  await studio.getByRole('textbox', { name: HEADING, exact: true }).fill(REQUEST);
  await studio.getByRole('button', { name: 'Suggest charts', exact: true }).click();
}

it('shows the entry only with a connection, rows and an editable Data step, and states whether rows are sent', async () => {
  provider();
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(studio.getByRole('heading', { name: HEADING })).not.toBeInTheDocument();
  await connect(studio);
  const entry = studio.getByRole('region', { name: HEADING });
  await expect.element(entry).toBeVisible();
  await expect.element(entry.getByRole('button', { name: 'Suggest charts' })).toBeDisabled();
  await studio.getByRole('textbox', { name: HEADING }).fill('   ');
  await expect.element(entry.getByRole('button', { name: 'Suggest charts' })).toBeDisabled();
  await expect
    .element(entry.getByRole('paragraph'))
    .toHaveTextContent('No rows are sent. Pick a chart to open it in the editor.');
  await studio.getByText('Send rows for this chart', { exact: true }).click();
  await expect
    .element(entry.getByRole('paragraph'))
    .toHaveTextContent('Rows are sent for this chart. Pick a chart to open it in the editor.');
  for (const step of ['Visualize', 'Publish']) {
    await studio.getByRole('link', { name: step, exact: true }).click();
    await expect.element(entry).not.toBeInTheDocument();
    await studio.getByRole('link', { name: 'Data', exact: true }).click();
    await expect.element(entry).toBeVisible();
  }
  await studio.getByRole('button', { name: 'Forget key', exact: true }).click();
  await expect.element(studio.getByRole('button', { name: 'Use an endpoint' })).toBeVisible();
  await expect.element(entry).not.toBeInTheDocument();
  await connect(studio);
  await expect.element(entry).toBeVisible();
  const { store } = await openStore();
  const [chart] = await store.list();
  await holdChartLock(chart.id, true);
  await expect
    .element(studio.getByText('This chart is open in another tab.', { exact: true }))
    .toBeVisible();
  await expect.element(entry).not.toBeInTheDocument();
});

it('keeps the entry hidden when the connected chart has no rows', async () => {
  provider();
  const mapSpec = referencePatterns.find(({ id }) => id === 'map')?.spec;
  if (!mapSpec || !('type' in mapSpec) || mapSpec.type !== 'map') throw new Error('Missing map.');
  const project = newProject({
    ...structuredClone(mapSpec),
    data: [],
    points: {
      data: [{ lat: 40, lon: -74 }],
      latitude: { field: 'lat', type: 'quantitative' },
      longitude: { field: 'lon', type: 'quantitative' },
    },
  });
  const studio = await renderStudio({ hash: '#/data', project });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await expect.element(studio.getByText('Loading', { exact: true })).not.toBeInTheDocument();
  await expect.element(studio.getByRole('heading', { name: HEADING })).not.toBeInTheDocument();
});

it.each([
  'chart',
  'table',
])('draws each candidate from a %s, picks into Visualize and restores the whole chart with one named Undo', async (kind) => {
  provider();
  const project = newProject(
    kind === 'chart'
      ? structuredClone(revenueSpec)
      : {
          type: 'table',
          data: structuredClone(revenueSpec.data),
          columns: [{ key: 'year' }, { key: 'revenue' }, { key: 'company' }],
        },
  );
  const studio = await renderStudio({ hash: '#/data', project });
  const before = await readDocument(studio);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: TITLES[2], exact: true })).toBeEnabled();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(TITLES.map((title, index) => `${title}${CAPTIONS[index]}`));
  const changed = applyOperations(project, FIRST_CALLS, { now: Date.now, newId: () => 'id' });
  if (!changed.ok) throw new Error(changed.message);
  const renamed = applyOperations(
    project,
    [{ name: 'data.renameColumn', input: { column: 'company', name: 'Firm' } }],
    { now: Date.now, newId: () => 'id' },
  );
  if (!renamed.ok) throw new Error(renamed.message);
  const specs = [changed.project.spec, project.spec, renamed.project.spec];
  for (const [index, title] of TITLES.entries()) {
    const svg = thumbnailFor(specs[index]);
    const image = group.getByRole('img', { name: `Thumbnail: ${title}`, exact: true });
    await expect.element(image).toBeVisible();
    if (svg)
      await expect
        .element(image)
        .toHaveAttribute('src', `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    else await expect.element(image).not.toHaveAttribute('src');
  }
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toBeDisabled();
  await group.getByRole('button', { name: TITLES[0], exact: true }).click();
  await expect
    .element(studio.getByRole('link', { name: 'Visualize', exact: true }))
    .toHaveAttribute('aria-current', 'step');
  await expect.element(undo).toHaveAccessibleDescription('Assistant: Revenue by company');
  expect(await readDocument(studio)).toEqual(changed.project.spec);
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(undo).toBeDisabled();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect.element(group).not.toBeInTheDocument();
});

it('shows finished candidates during a run, stops through the composer and clears them without an edit', async () => {
  provider(candidates.exchanges, 1);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  const group = studio.getByRole('group', { name: 'Suggested charts' });
  await expect.element(group.getByRole('button', { name: TITLES[0], exact: true })).toBeDisabled();
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'Suggesting charts' }))
    .toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Clear suggestions' })).toBeDisabled();
  await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.element(group.getByRole('button', { name: TITLES[0], exact: true })).toBeEnabled();
  await expect
    .element(studio.getByText('Suggesting charts', { exact: true }))
    .not.toBeInTheDocument();
  expect(
    group
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual([`${TITLES[0]}${CAPTIONS[0]}`]);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await studio.getByRole('button', { name: 'Clear suggestions', exact: true }).click();
  await expect.element(group).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Clear suggestions' }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Suggest charts' })).toBeEnabled();
});

it('shows the session limit message and allows a new suggestion run', async () => {
  provider([...length.exchanges, ...candidates.exchanges]);
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await connect(studio);
  await suggest(studio);
  const message = studio.getByText(
    'The assistant reached its limit before finishing. Only the charts it finished are shown.',
    { exact: true },
  );
  await expect.element(message).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await studio.getByRole('button', { name: 'Suggest charts', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Suggested charts' })
        .getByRole('button', { name: TITLES[2], exact: true }),
    )
    .toBeEnabled();
  await expect.element(message).not.toBeInTheDocument();
});
