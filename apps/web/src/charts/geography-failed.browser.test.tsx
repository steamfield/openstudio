/**
 * A set that will not load leaves a notice and Try again while edits, the assistant and outside
 * changes still work. Publish refuses image and embed downloads without files or error logs.
 *
 * The World countries atlas module stays failed for the whole file, isolating these cases from
 * successful boundary loads.
 */
import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import {
  type BundledGeographyId,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from '@openstudio/core/geography/types';
import type { OperationCall } from '@openstudio/core/operations/types';
import { newProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { afterEach, beforeAll, expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { forgetKey } from '../assistant/keys/vault';
import { runOperationWithBoundaries } from '../editor/commands/run-operation';
import { type EditorAction, editorReducer, initialEditorState } from '../editor/state/state';
import { openStore } from '../store/open-store';
import {
  connectEndpoint,
  recordedReply,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { saveStatus } from '../test/autosave';
import { commandDeps } from '../test/command-deps';
import {
  captureProjectDownload,
  captureProjectDownloadBytes,
  renameDocument,
} from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { attachOpened } from './geography';

type Row = Record<string, string | number>;

const NOT_LOADED =
  'The World countries boundaries could not be loaded. Check the connection and try again.';
const EXPORT_REFUSED = "The map hasn't loaded yet. Press Try again on the map, then export.";
const CHART_ID = 'chart-under-test';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

/** A bundled map before its boundaries are attached, as a saved file holds it. */
function bundledMap(
  id: BundledGeographyId,
  column: string,
  rows: Row[],
  title = 'Rates',
): StudioProject {
  const spec: GeoMapSpec = {
    type: 'map',
    data: rows,
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title },
  };
  return {
    ...newProject(spec),
    geography: { source: { kind: 'bundled', id }, match: { columns: [column] } },
  };
}

function table(rows: Row[], title: string): StudioProject {
  const spec: TableSpec = {
    type: 'table',
    data: rows,
    columns: Object.keys(rows[0] ?? {}).map((key) => ({ key })),
    search: false,
    chrome: { title },
  };
  return newProject(spec);
}

function undoButton(studio: Awaited<ReturnType<typeof renderStudio>>) {
  return studio
    .getByRole('main', { name: 'Canvas' })
    .getByRole('button', { name: 'Undo', exact: true });
}

function documentMenu(studio: Awaited<ReturnType<typeof renderStudio>>, title: string) {
  return studio.getByRole('button', { name: `${title}, document menu`, exact: true });
}

function openedChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return route.id;
}

/** Command deps over the real reducer, starting from `project`, on that chart's route. */
function editorOver(project: StudioProject) {
  const route = location.hash;
  location.hash = `#/chart/${CHART_ID}/data`;
  onTestFinished(() => {
    location.hash = route;
  });
  let state = editorReducer(initialEditorState(), { type: 'chartOpened', project, revision: 1 });
  const actions: EditorAction[] = [];
  const deps = commandDeps({
    getState: () => state,
    dispatch(action) {
      actions.push(action);
      state = editorReducer(state, action);
    },
    navigate() {},
  });
  return { deps, actions, state: () => state };
}

/** Answers the assistant endpoint with `call` once, and every other request as the network does. */
function replyWith(call: OperationCall) {
  const original = globalThis.fetch;
  const responses = recordedReply(call);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://assistant.test/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    const next = responses.shift();
    if (!next) throw new Error('Missing recorded response.');
    return next();
  });
}

// This file owns a failed atlas import; no successful-load test shares its module cache.
vi.doMock('world-atlas/countries-50m.json', () => {
  throw new Error('Failed to fetch dynamically imported module.');
});

test('When the set will not load the chart opens with a notice and Try again, and a title edit still saves', async () => {
  const project = bundledMap(
    'world-countries',
    'Country',
    [
      { Country: 'Japan', Rate: 2.6 },
      { Country: 'Brazil', Rate: 7.9 },
    ],
    'Rates by country',
  );
  const studio = await renderStudio({ project });
  await expect.element(studio.getByText(NOT_LOADED, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Try again', exact: true }))
    .toBeVisible();
  await expect.element(documentMenu(studio, 'Rates by country')).toBeVisible();

  await renameDocument(studio, 'Renamed countries');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const { store } = await openStore();
  const record = await store.get(openedChartId());
  if (!record) throw new Error('Expected the saved chart.');
  expect(record.meta.title).toBe('Renamed countries');
  expect(JSON.parse(record.body).spec).toEqual(
    JSON.parse(
      serializeProject({
        ...project,
        spec: { ...project.spec, chrome: { title: 'Renamed countries' } },
      }),
    ).spec,
  );
});

test('A press whose set will not load says so with the canvas sentence, logs once and changes nothing', async () => {
  const warn = vi.spyOn(console, 'warn');
  const { deps, actions } = editorOver(table([{ Country: 'Japan', Rate: 2.6 }], 'Rates'));
  await expect(
    runOperationWithBoundaries(deps, {
      name: 'chartType.choose',
      input: { type: 'choropleth', geography: 'world-countries' },
    }),
  ).resolves.toEqual({ status: 'not-loaded', message: NOT_LOADED });
  expect(actions).toEqual([]);
  expect(warn.mock.calls.map(([message]) => message)).toEqual([
    'Could not load the World countries boundaries for chartType.choose.',
  ]);
});

test('Publish for an unattached map says the export refusal once, in Embed, with no notice or log until a press', async () => {
  const log = vi.spyOn(console, 'error');
  const project = bundledMap('world-countries', 'Country', [{ Country: 'Japan', Rate: 2.6 }]);
  const studio = await renderStudio({ project, hash: '#/publish' });
  const embed = studio.getByRole('group', { name: 'Embed', exact: true });
  const download = embed.getByRole('button', { name: 'Download embed', exact: true });
  await expect.element(download).toHaveAccessibleDescription(EXPORT_REFUSED);
  await expect
    .element(embed.getByRole('status'))
    .toHaveTextContent("The map hasn't loaded yet.Press Try again on the map, then export.");
  await expect.element(embed.getByRole('region', { name: 'Embed code' })).not.toBeInTheDocument();
  const image = studio.getByRole('group', { name: 'Image', exact: true });
  const exportImage = image.getByRole('button', { name: 'Export image', exact: true });
  await expect.element(exportImage).toBeEnabled();
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }))
    .not.toBeInTheDocument();
  expect(log.mock.calls).toEqual([]);

  const embeds = captureProjectDownloadBytes();
  await download.click();
  await expect
    .element(embed.getByRole('status'))
    .toHaveTextContent("The map hasn't loaded yet.Press Try again on the map, then export.");
  expect(embeds).toEqual([]);
  expect(log.mock.calls).toEqual([]);

  const images = captureProjectDownload();
  await expect.element(image.getByRole('status')).not.toBeInTheDocument();
  await exportImage.click();
  await expect.element(image.getByRole('status')).toBeVisible();
  await expect
    .element(image.getByRole('status'))
    .toHaveTextContent("The map hasn't loaded yet.Press Try again on the map, then export.");
  expect(images).toEqual([]);
  // geography-boundary-press.browser.test.tsx:219 pins the command path; recheck after Image settles.
  expect(embeds).toEqual([]);
  expect(log.mock.calls).toEqual([]);
});

test('Try again while the set still fails loads it again and keeps the notice and the chart', async () => {
  const warn = vi.spyOn(console, 'warn');
  const project = bundledMap('world-countries', 'Country', [{ Country: 'Japan', Rate: 2.6 }]);
  const studio = await renderStudio({ project });
  const notice = studio.getByText(NOT_LOADED, { exact: true });
  await expect.element(notice).toBeVisible();
  const opened = warn.mock.calls.length;

  await studio.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect
    .poll(() =>
      warn.mock.calls
        .slice(opened)
        .map(([message]) => String(message))
        .filter((message) => message.includes('boundaries')),
    )
    .toEqual(['Could not load the World countries boundaries again.']);
  await expect.element(notice).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Rates, document menu', exact: true }))
    .toBeVisible();
});

test('On a map whose set will not load, a press that does not need the set applies and one that reads its regions says so', async () => {
  const project = bundledMap('world-countries', 'Country', [{ Country: 'Japan', Rate: 2.6 }]);
  // This press starts on an opened map whose load already failed, even when run alone.
  await expect(attachOpened(project)).resolves.toEqual(project);
  const warn = vi.spyOn(console, 'warn');
  const { deps, state } = editorOver(project);

  const renamed = await runOperationWithBoundaries(deps, {
    name: 'document.rename',
    input: { title: 'Renamed' },
  });
  const assigned = await runOperationWithBoundaries(deps, {
    name: 'map.assignRegion',
    input: { place: 'Japan', featureId: '392' },
  });

  expect([renamed, assigned]).toEqual([
    { status: 'applied' },
    { status: 'not-loaded', message: NOT_LOADED },
  ]);
  expect(state().history.past.map(({ label }) => label)).toEqual(['Rename to “Renamed”']);
  expect(warn.mock.calls.map(([message]) => message)).toEqual([
    'Could not load the World countries boundaries for map.assignRegion.',
  ]);
});

test('On a map whose set will not load, the assistant sets the title as one undo step and the notice stays', async () => {
  replyWith({ name: 'text.set', input: { key: 'title', text: 'Assistant title' } });
  const project = bundledMap('world-countries', 'Country', [{ Country: 'Japan', Rate: 2.6 }]);
  const studio = await renderStudio({ project });
  const notice = studio.getByText(NOT_LOADED, { exact: true });
  await expect.element(notice).toBeVisible();
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await request.fill('Set the title');
  await studio.userEvent.keyboard('{Enter}');

  await expect
    .element(studio.getByRole('button', { name: 'Assistant title, document menu', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('log', { name: 'Conversation', exact: true }))
    .toHaveAttribute('aria-busy', 'false');
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Assistant: Set the title to “Assistant title”');
  await expect.element(notice).toBeVisible();
});

test('A local file changed outside the editor while its set will not load replaces the map as one undo step and keeps the notice', async () => {
  const project = bundledMap('world-countries', 'Country', [{ Country: 'Japan', Rate: 2.6 }]);
  const studio = await renderStudio({ store: 'local', project });
  if (!studio.local) throw new Error('Expected a local server.');
  const notice = studio.getByText(NOT_LOADED, { exact: true });
  await expect.element(notice).toBeVisible();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const outside = { ...project, spec: { ...project.spec, chrome: { title: 'Outside rates' } } };

  await studio.local.writeFile(`charts/${openedChartId()}.studio.json`, serializeProject(outside));

  await expect.element(documentMenu(studio, 'Outside rates')).toBeVisible();
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('change made outside the editor');
  await expect.element(notice).toBeVisible();
  await undoButton(studio).click();
  await expect.element(documentMenu(studio, 'Rates')).toBeVisible();
  await expect.element(notice).toBeVisible();
  await expect.element(undoButton(studio)).toBeDisabled();
});
