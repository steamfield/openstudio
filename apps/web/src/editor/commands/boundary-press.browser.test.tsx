/**
 * Presses that wait for one set's boundaries: each resolves when the load does, the first
 * applies, and every other comes back dropped with its reason. The US states' module is held until
 * the last case releases it, so every press here waits for it.
 */
import type { TableSpec } from '@opendata-ai/openchart-core';
import type { OperationCall } from '@openstudio/core/operations/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { expect, onTestFinished, test, vi } from 'vitest';
import { commandDeps } from '../../test/command-deps';
import { editorReducer, initialEditorState } from '../state/state';
import { forgetWaitingPresses, runOperationWithBoundaries } from './run-operation';

/** Releases the held US states module. */
let releaseStates: () => void = () => {};
const statesHeld = new Promise<void>((resolve) => {
  releaseStates = resolve;
});

vi.doMock('us-atlas/states-10m.json', async (importOriginal) => {
  await statesHeld;
  return importOriginal();
});

/** A table of two states' rates, the chart both presses start on. */
function ratesTable(): StudioProject {
  const spec: TableSpec = {
    type: 'table',
    data: [
      { State: 'Texas', Rate: 4.2 },
      { State: 'Ohio', Rate: 3.1 },
    ],
    columns: [{ key: 'State' }, { key: 'Rate' }],
    search: false,
    chrome: { title: 'Rates' },
  };
  return newProject(spec);
}

/** Command deps over the real reducer, on a chart route, starting from `project`. */
function editorOver(project: StudioProject) {
  const route = location.hash;
  location.hash = '#/chart/two-presses/data';
  onTestFinished(() => {
    location.hash = route;
  });
  let state = editorReducer(initialEditorState(), { type: 'chartOpened', project, revision: 1 });
  const deps = commandDeps({
    getState: () => state,
    dispatch(action) {
      state = editorReducer(state, action);
    },
    navigate() {},
  });
  return { deps, state: () => state };
}

const choose = (type: 'choropleth' | 'symbolMap'): OperationCall => ({
  name: 'chartType.choose',
  input: { type, geography: 'us-states' },
});

// The load is still held here, so the press waits until its signal aborts.
test('A press whose signal aborts while it waits is dropped as cancelled and changes nothing', async () => {
  const { deps, state } = editorOver(ratesTable());
  const controller = new AbortController();
  const pressed = runOperationWithBoundaries(deps, choose('choropleth'), {
    signal: controller.signal,
  });

  controller.abort();

  await expect(pressed).resolves.toEqual({ status: 'dropped', reason: 'cancelled' });
  expect(state().history.past).toEqual([]);
});

// Still held: the press made before the chart closed waits on, and so does the one made after.
test('Closing a chart forgets its waiting presses, so the same press on the reopened chart waits for the load', async () => {
  const before = editorOver(ratesTable());
  const closed = new AbortController();
  const onClosed = runOperationWithBoundaries(before.deps, choose('choropleth'), {
    signal: closed.signal,
  });

  forgetWaitingPresses('two-presses');
  const reopened = editorOver(ratesTable());
  const again = new AbortController();
  const onReopened = runOperationWithBoundaries(reopened.deps, choose('choropleth'), {
    signal: again.signal,
  });
  closed.abort();
  again.abort();

  await expect(onClosed).resolves.toEqual({ status: 'dropped', reason: 'cancelled' });
  await expect(onReopened).resolves.toEqual({ status: 'dropped', reason: 'cancelled' });
  expect([before.state().history.past, reopened.state().history.past]).toEqual([[], []]);
});

test('Two different presses waiting on one load both resolve: the first applies, the second is dropped because the chart changed', async () => {
  const { deps, state } = editorOver(ratesTable());
  const choropleth = runOperationWithBoundaries(deps, choose('choropleth'));
  const symbols = runOperationWithBoundaries(deps, choose('symbolMap'));
  expect(state().history.past).toEqual([]);

  releaseStates();

  await expect(choropleth).resolves.toEqual({ status: 'applied' });
  await expect(symbols).resolves.toEqual({ status: 'dropped', reason: 'chart-changed' });
  expect(state().history.past.map(({ label }) => label)).toEqual([
    'Change chart type to Choropleth map',
  ]);
});
