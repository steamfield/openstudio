/**
 * The editor's map boundaries past the given cases: a press that waits for a set before it
 * applies, which loads still apply to the open chart, presses on two charts, exports and the
 * Publish step for an unattached map, the canvas for a chart that is not a map, and a map whose
 * set fails: edits that do not need the set, an outside change, Try again and the canvas
 * sentence.
 */
import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { geographyLoadMessage, ProjectFormatError } from '@openstudio/core/errors';
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { attachGeography } from '@openstudio/core/geography/attach';
import {
  type BundledGeographyId,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from '@openstudio/core/geography/types';
import type { OperationCall } from '@openstudio/core/operations/types';
import {
  newProject,
  parseProject,
  type StudioProject,
  serializeProject,
} from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { loadGeography } from '@openstudio/geography/load';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { afterEach, beforeAll, expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { forgetKey } from '../assistant/keys/vault';
import { downloadCurrentEmbed } from '../editor/commands/downloads';
import { downloadImageFile } from '../editor/commands/image-export';
import { runOperation, runOperationWithBoundaries } from '../editor/commands/run-operation';
import { type EditorAction, editorReducer, initialEditorState } from '../editor/state/state';
import {
  connectEndpoint,
  recordedReply,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { saveStatus } from '../test/autosave';
import { commandDeps } from '../test/command-deps';
import { captureProjectDownload, captureProjectDownloadBytes } from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { preview } from '../test/visualize-step';
import { boundaryNotice, loadedGeography, loadStillApplies, recordAttach } from './geography';

type Row = Record<string, string | number>;

const NOT_LOADED =
  'The World countries boundaries could not be loaded. Check the connection and try again.';
const EXPORT_REFUSED = "The map hasn't loaded yet. Press Try again on the map, then export.";
const CHART_ID = 'chart-under-test';

const STATE_ROWS: Row[] = [
  { State: 'Texas', Rate: 4.2 },
  { State: 'Ohio', Rate: 3.1 },
];

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

/** A bundled map before its boundaries are attached, as a saved file holds it. */
function bundledMap(id: BundledGeographyId, column: string, rows: Row[]): StudioProject {
  const spec: GeoMapSpec = {
    type: 'map',
    data: rows,
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Rates' },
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

/** Makes the world boundaries' module fail to load, as offline or with a stale chunk, for the rest of the file. */
function failWorldAtlas() {
  vi.doMock('world-atlas/countries-50m.json', () => {
    throw new Error('Failed to fetch dynamically imported module.');
  });
}

/** Answers the assistant endpoint with `call` once, and every other request as the network does. */
function replyWith(call: OperationCall) {
  const original = globalThis.fetch;
  const responses = recordedReply(call);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    const next = responses.shift();
    if (!next) throw new Error('Missing recorded response.');
    return next();
  });
}

test('A press that names a set not yet loaded waits for it, applies as one undo step, and ignores a second press', async () => {
  const { deps, state } = editorOver(table([{ FIPS: '48453', Rate: 4.2 }], 'Rates by county'));
  const choose: OperationCall = {
    name: 'chartType.choose',
    input: { type: 'choropleth', geography: 'us-counties' },
  };
  expect(loadedGeography('us-counties')).toBeUndefined();
  const first = runOperationWithBoundaries(deps, choose);
  const second = runOperationWithBoundaries(deps, choose);
  // The second press is ignored at once, while the first still waits for the counties.
  await expect(second).resolves.toEqual({ status: 'dropped', reason: 'superseded' });
  expect(state().history.past).toEqual([]);
  await expect(first).resolves.toEqual({ status: 'applied' });
  const { past, present } = state().history;
  expect(past.map(({ label }) => label)).toEqual(['Change chart type to Choropleth map']);
  expect(present.geography).toEqual({
    source: { kind: 'bundled', id: 'us-counties' },
    match: { columns: ['FIPS'] },
  });
  expect(mapOf(present.spec)?.geo.features).toEqual(loadedGeography('us-counties')?.geo.features);
});

// The rename lands while the press still waits for US states, which nothing here has loaded yet.
test('A press whose chart is edited while it waits is dropped', async () => {
  const { deps, state } = editorOver(table(STATE_ROWS, 'Rates by state'));
  const waiting = runOperationWithBoundaries(deps, {
    name: 'chartType.choose',
    input: { type: 'choropleth', geography: 'us-states' },
  });
  const renamed = runOperation(
    deps,
    { name: 'document.rename', input: { title: 'Renamed' } },
    () => {},
  );
  expect(renamed).toBe(true);
  const history = state().history;
  await expect(waiting).resolves.toEqual({ status: 'dropped', reason: 'chart-changed' });
  expect(state().history).toBe(history);
  expect(history.past).toHaveLength(1);
});

test('A load applies only to the chart it started on, holding the same document', async () => {
  const attached = attachGeography(
    bundledMap('us-states', 'State', STATE_ROWS),
    await loadGeography('us-states'),
  );
  const waiting = parseProject(serializeProject(attached));
  const renamed = { ...waiting, spec: { ...waiting.spec, chrome: { title: 'Renamed' } } };
  const started = { chartId: 'a', project: waiting };
  const cases = [
    { open: { chartId: 'a', project: waiting }, applies: true },
    { open: { chartId: 'a', project: attached }, applies: true },
    { open: { chartId: 'b', project: waiting }, applies: false },
    { open: { chartId: null, project: waiting }, applies: false },
    { open: { chartId: 'a', project: renamed }, applies: false },
  ];
  expect(cases.map(({ open }) => loadStillApplies(started, open))).toEqual(
    cases.map(({ applies }) => applies),
  );
  expect(
    loadStillApplies({ chartId: null, project: waiting }, { chartId: null, project: waiting }),
  ).toBe(false);
});

test('A press waiting on one chart leaves the same press on another chart to run', async () => {
  // The counties loaded in an earlier test, so the first press waits only for its next turn.
  const { deps, state } = editorOver(table([{ FIPS: '48453', Rate: 4.2 }], 'Rates'));
  const choose: OperationCall = {
    name: 'chartType.choose',
    input: { type: 'choropleth', geography: 'us-counties' },
  };
  const onFirst = runOperationWithBoundaries(deps, choose);
  location.hash = '#/chart/another-chart/data';
  const onSecond = runOperationWithBoundaries(deps, choose);

  // The first chart closed while its press waited; the second chart's press applies.
  await expect(onFirst).resolves.toEqual({ status: 'dropped', reason: 'chart-changed' });
  await expect(onSecond).resolves.toEqual({ status: 'applied' });
  expect(state().history.past.map(({ label }) => label)).toEqual([
    'Change chart type to Choropleth map',
  ]);
  expect(state().history.present.geography).toEqual({
    source: { kind: 'bundled', id: 'us-counties' },
    match: { columns: ['FIPS'] },
  });
});

test('The canvas says the connection while a set has not loaded, and that the map could not be drawn once a loaded set would not attach', () => {
  // A loaded set fails to attach only for a recipe no saved file can hold (opening prepares it
  // first), so no step reaches it; the canvas reads this sentence.
  const connection = geographyLoadMessage('US counties');
  const sentences = [boundaryNotice('us-counties')];
  recordAttach('us-counties', false);
  sentences.push(boundaryNotice('us-counties'));
  recordAttach('us-counties', true);
  sentences.push(boundaryNotice('us-counties'));
  const notDrawn = 'The map could not be drawn. Reload the page and try again.';
  expect(sentences).toEqual([connection, notDrawn, connection]);
});

test('Image export of an unattached map refuses with its sentence and downloads nothing', async () => {
  const files = captureProjectDownload();
  const project = bundledMap('us-states', 'State', STATE_ROWS);
  await expect(
    downloadImageFile(
      project,
      project.spec,
      DEFAULT_IMAGE_OPTIONS,
      768,
      new AbortController().signal,
      createMemoryThemeStore(),
    ),
  ).rejects.toEqual(new ProjectFormatError(EXPORT_REFUSED));
  expect(files).toEqual([]);
});

test('Download embed of an unattached map returns its sentence, logs nothing and downloads nothing', async () => {
  const files = captureProjectDownloadBytes();
  const log = vi.spyOn(console, 'error');
  const { deps, actions, state } = editorOver(bundledMap('us-states', 'State', STATE_ROWS));
  await expect(downloadCurrentEmbed(deps)).resolves.toEqual({
    tone: 'warning',
    message: EXPORT_REFUSED,
  });
  expect(actions.map(({ type }) => type)).toEqual(['exportStarted', 'exportStopped']);
  expect(state().notice).toBeNull();
  expect(log.mock.calls).toEqual([]);
  expect(files).toEqual([]);
});

test('A chart that is not a map draws with no boundaries notice', async () => {
  const studio = await renderStudio({ project: table(STATE_ROWS, 'Rates by state') });
  await expect.element(preview(studio).getByRole('columnheader', { name: /^State/ })).toBeVisible();
  await expect.element(studio.getByText(NOT_LOADED, { exact: true })).not.toBeInTheDocument();
});

// The tests below fail the world boundaries' module, which stays failed for the rest of the file.
test('A press whose set will not load says so with the canvas sentence, logs once and changes nothing', async () => {
  failWorldAtlas();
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
  failWorldAtlas();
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
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Image', exact: true })
        .getByRole('button', { name: 'Export image', exact: true }),
    )
    .toBeEnabled();
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }))
    .not.toBeInTheDocument();
  expect(log.mock.calls).toEqual([]);
});

test('Try again while the set still fails loads it again and keeps the notice and the chart', async () => {
  failWorldAtlas();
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
  failWorldAtlas();
  const warn = vi.spyOn(console, 'warn');
  const { deps, state } = editorOver(
    bundledMap('world-countries', 'Country', [{ Country: 'Japan', Rate: 2.6 }]),
  );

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
  failWorldAtlas();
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
  failWorldAtlas();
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
