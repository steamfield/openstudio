/**
 * Boundary presses keep one undo step, drop stale work and let another chart's press run.
 * Unattached maps refuse exports with their sentence, and the canvas distinguishes unavailable
 * boundaries from sets that loaded but could not attach.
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
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { forgetKey } from '../assistant/keys/vault';
import { downloadCurrentEmbed } from '../editor/commands/downloads';
import { downloadImageFile } from '../editor/commands/image-export';
import { runOperation, runOperationWithBoundaries } from '../editor/commands/run-operation';
import { type EditorAction, editorReducer, initialEditorState } from '../editor/state/state';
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
