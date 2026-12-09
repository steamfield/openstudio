/**
 * A set whose load fails for a reason that is not the connection (its atlas arrives but cannot be
 * read): the map opens without boundaries and the canvas says the map could not be drawn, and a
 * press or an assistant call that needs the set gets the editor's fixed sentence, each logged once.
 */
import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { geographyLoadMessage } from '@openstudio/core/errors';
import { REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { UNEXPECTED_FAILURE_MESSAGE } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import {
  loadBoundariesForAssistant,
  runOperationWithBoundaries,
} from '../editor/commands/run-operation';
import { editorReducer, initialEditorState } from '../editor/state/state';
import { commandDeps } from '../test/command-deps';
import { renderStudio } from '../test/studio';

const CONNECTION = geographyLoadMessage('World countries');
const NOT_DRAWN = 'The map could not be drawn. Reload the page and try again.';
const CHOOSE_WORLD: OperationCall = {
  name: 'chartType.choose',
  input: { type: 'choropleth', geography: 'world-countries' },
};

// The world atlas arrives without its countries, so turning it into regions fails: a bug, not
// the connection. Third-party data, mocked for the whole file before anything imports it.
vi.doMock('world-atlas/countries-50m.json', () => ({
  default: { type: 'Topology', objects: {}, arcs: [] },
}));

beforeEach(() => {
  vi.restoreAllMocks();
});

/** A world map as a saved file holds it, its boundaries not attached. */
function worldMap(): StudioProject {
  const spec: GeoMapSpec = {
    type: 'map',
    data: [{ Country: 'Japan', Rate: 2.6 }],
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Rates by country' },
  };
  return {
    ...newProject(spec),
    geography: {
      source: { kind: 'bundled', id: 'world-countries' },
      match: { columns: ['Country'] },
    },
  };
}

/** Command deps over the real reducer, on a chart route, starting from a country table. */
function editorOverTable() {
  const route = location.hash;
  location.hash = '#/chart/chart-under-test/data';
  onTestFinished(() => {
    location.hash = route;
  });
  const table: TableSpec = {
    type: 'table',
    data: [{ Country: 'Japan', Rate: 2.6 }],
    columns: [{ key: 'Country' }, { key: 'Rate' }],
    search: false,
  };
  let state = editorReducer(initialEditorState(), {
    type: 'chartOpened',
    project: newProject(table),
    revision: 1,
  });
  const deps = commandDeps({
    getState: () => state,
    dispatch(action) {
      state = editorReducer(state, action);
    },
    navigate() {},
  });
  return { deps, state: () => state };
}

/** The first argument of each console call that mentions boundaries. */
function boundaryMessages(spy: { mock: { calls: unknown[][] } }): string[] {
  return spy.mock.calls
    .map(([message]) => String(message))
    .filter((message) => message.includes('boundaries'));
}

test('A map whose set fails unexpectedly opens saying it could not be drawn, with Try again, and logs once', async () => {
  const error = vi.spyOn(console, 'error');
  const warn = vi.spyOn(console, 'warn');
  const studio = await renderStudio({ project: worldMap() });

  await expect.element(studio.getByText(NOT_DRAWN, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Try again', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Rates by country, document menu', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText(CONNECTION, { exact: true })).not.toBeInTheDocument();
  const refine = studio.getByRole('tabpanel');
  await expect
    .element(refine.getByRole('heading', { name: /^Match/ }))
    .toHaveTextContent('MatchNot loaded');
  await expect
    .element(
      refine.getByText('The match report appears once the boundaries load.', { exact: true }),
    )
    .toBeVisible();
  expect(boundaryMessages(error)).toEqual([
    'Loading the World countries boundaries to open the map failed unexpectedly.',
  ]);
  expect(error.mock.calls[0]?.[1]).toBeInstanceOf(TypeError);
  expect(boundaryMessages(warn)).toEqual([]);
});

test('A press and an assistant call that need a set failing unexpectedly get the fixed sentence, logged once each', async () => {
  const error = vi.spyOn(console, 'error');
  const { deps, state } = editorOverTable();
  const before = state();

  const pressed = await runOperationWithBoundaries(deps, CHOOSE_WORLD);
  const answered = await loadBoundariesForAssistant(deps, CHOOSE_WORLD);

  expect([pressed, answered]).toEqual([
    { status: 'refused', message: UNEXPECTED_FAILURE_MESSAGE },
    { ok: false, message: UNEXPECTED_FAILURE_MESSAGE },
  ]);
  expect(state()).toBe(before);
  expect(boundaryMessages(error)).toEqual([
    'Loading map boundaries for chartType.choose failed unexpectedly.',
    'Loading map boundaries for chartType.choose failed unexpectedly.',
  ]);
});
