/**
 * The editor's map boundaries past the given cases: which loads still apply to the open chart,
 * which sets an operation names, an operation on a set that has not loaded, exports of an
 * unattached map, the canvas for a chart that is not a map, and Try again while the set still
 * fails.
 */
import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '@openstudio/core/errors';
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { attachGeography } from '@openstudio/core/geography/attach';
import {
  type BundledGeographyId,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from '@openstudio/core/geography/types';
import type { OperationCall } from '@openstudio/core/operations/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { loadGeography } from '@openstudio/geography/load';
import { expect, onTestFinished, test, vi } from 'vitest';
import { downloadCurrentEmbed } from '../editor/commands/downloads';
import { downloadImageFile } from '../editor/commands/image-export';
import { runOperation } from '../editor/commands/run-operation';
import { type EditorAction, editorReducer, initialEditorState } from '../editor/state/state';
import { createMemoryThemeStore } from '../store/open-theme-store';
import { commandDeps } from '../test/command-deps';
import { captureProjectDownload, captureProjectDownloadBytes } from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { preview } from '../test/visualize-step';
import { geographiesNamedBy, loadedGeography, loadStillApplies } from './geography';

type Row = Record<string, string | number>;

const NOT_LOADED = "The map's boundaries could not be loaded.";
const EXPORT_REFUSED = "Load the map's boundaries before exporting.";

const STATE_ROWS: Row[] = [
  { State: 'Texas', Rate: 4.2 },
  { State: 'Ohio', Rate: 3.1 },
];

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

function stateTable(): StudioProject {
  const table: TableSpec = {
    type: 'table',
    data: STATE_ROWS,
    columns: [{ key: 'State' }, { key: 'Rate' }],
    search: false,
    chrome: { title: 'Rates by state' },
  };
  return newProject(table);
}

/** Command deps over the real reducer, starting from `project`. */
function editorOver(project: StudioProject) {
  let state = editorReducer(initialEditorState(), {
    type: 'chartOpened',
    project,
    revision: 1,
  });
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

/** Makes the world boundaries' module fail to load, as it does offline or with a stale chunk. */
function failWorldAtlas() {
  vi.doMock('world-atlas/countries-50m.json', () => {
    throw new Error('Failed to fetch dynamically imported module.');
  });
  onTestFinished(() => vi.doUnmock('world-atlas/countries-50m.json'));
}

// Runs first on purpose: nothing in this file has loaded US states yet.
test('Choosing a map on a set that has not loaded is refused, loads it, and then applies as one undo step', async () => {
  const { deps, state } = editorOver(stateTable());
  const choose: OperationCall = {
    name: 'chartType.choose',
    input: { type: 'choropleth', geography: 'us-states' },
  };
  const refusals: string[] = [];
  expect(runOperation(deps, choose, (message) => refusals.push(message))).toBe(false);
  expect(refusals).toEqual(["Load the map's boundaries first."]);
  expect(state().history.past).toEqual([]);

  await expect.poll(() => loadedGeography('us-states')).toBeDefined();
  expect(runOperation(deps, choose, (message) => refusals.push(message))).toBe(true);
  expect(refusals).toHaveLength(1);
  const { past, present } = state().history;
  expect(past.map(({ label }) => label)).toEqual(['Change chart type to Choropleth map']);
  expect(present.geography).toEqual({
    source: { kind: 'bundled', id: 'us-states' },
    match: { columns: ['State'] },
  });
  expect(mapOf(present.spec)?.geo.features).toEqual(loadedGeography('us-states')?.geo.features);
});

test('A load applies only to the chart it was started for, while that chart still waits for the set', async () => {
  const waiting = bundledMap('us-states', 'State', STATE_ROWS);
  const attached = attachGeography(waiting, await loadGeography('us-states'));
  const otherSet = bundledMap('world-countries', 'State', STATE_ROWS);
  const requested = { chartId: 'a', id: 'us-states' as const };
  const cases = [
    { open: { chartId: 'a', project: waiting }, applies: true },
    { open: { chartId: 'b', project: waiting }, applies: false },
    { open: { chartId: null, project: waiting }, applies: false },
    { open: { chartId: 'a', project: attached }, applies: false },
    { open: { chartId: 'a', project: otherSet }, applies: false },
    { open: { chartId: 'a', project: stateTable() }, applies: false },
  ];
  expect(cases.map(({ open }) => loadStillApplies(requested, open))).toEqual(
    cases.map(({ applies }) => applies),
  );
});

test('The sets operations name are the choose geography and the setGeography id, once each', () => {
  const calls: OperationCall[] = [
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-counties' } },
    { name: 'map.setGeography', input: { id: 'europe-countries' } },
    { name: 'chartType.choose', input: { type: 'bar' } },
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'atlantis' } },
    { name: 'map.setGeography', input: { id: 'us-counties' } },
    { name: 'document.rename', input: { title: 'us-states' } },
  ];
  expect(geographiesNamedBy(calls)).toEqual(['us-counties', 'europe-countries']);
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
  onTestFinished(() => log.mockRestore());
  const { deps, actions, state } = editorOver(bundledMap('us-states', 'State', STATE_ROWS));
  await expect(downloadCurrentEmbed(deps)).resolves.toBe(EXPORT_REFUSED);
  expect(actions.map(({ type }) => type)).toEqual(['exportStarted', 'exportStopped']);
  expect(state().notice).toBeNull();
  expect(log.mock.calls).toEqual([]);
  expect(files).toEqual([]);
});

test('A chart that is not a map draws with no boundaries notice', async () => {
  const studio = await renderStudio({ project: stateTable() });
  await expect.element(preview(studio).getByRole('columnheader', { name: /^State/ })).toBeVisible();
  await expect.element(studio.getByText(NOT_LOADED, { exact: true })).not.toBeInTheDocument();
});

// Fails the world boundaries' module, which stays failed for the rest of the file, so it runs last.
test('Try again while the set still fails loads it again and keeps the notice and the chart', async () => {
  failWorldAtlas();
  const warn = vi.spyOn(console, 'warn');
  onTestFinished(() => warn.mockRestore());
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
    .toEqual(['Could not load the world-countries boundaries again.']);
  await expect.element(notice).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Rates, document menu', exact: true }))
    .toBeVisible();
});
