/** Repeat recovery through the editor as one undoable change. */
import { readAssignment } from '@openstudio/core/chart-types/assign';
import { RepeatedObservationsError } from '@openstudio/core/composition';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { repeatFixes } from '@openstudio/core/operations/repeat-fixes';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { commandDeps } from '../../test/command-deps';
import { editorState } from '../../test/fixtures/editor-state-fixtures';
import { editorReducer } from '../state/state';
import { createCommands } from './commands';

it.each([
  ['Sum', 'sum', 'Sum repeated categories', [915, 1103, 1408, 1505, 1631, 1810]],
  ['Average', 'mean', 'Average repeated categories', [183, 220.6, 281.6, 301, 326.2, 362]],
] as const)(
  '%s recovers a refused revenue Bar as one undo step',
  (label, op, undoLabel, values) => {
    // Historical sample values pin the six exact sums/means and the inferred year/revenue assignment.
    const original = newProject(revenueSpec);
    let state = editorState(original);
    const commands = createCommands(
      commandDeps({
        getState: () => state,
        dispatch: (action) => {
          state = editorReducer(state, action);
        },
        navigate: () => {},
      }),
    );
    const retry = { name: 'chartType.choose', input: { type: 'bar' } } satisfies TypedOperationCall;
    expect(commands.apply(retry)).toBe(false);
    const repeats = state.notice?.repeats;
    if (!repeats) throw new Error('Expected repeated categories.');
    expect(repeats.error).toEqual(new RepeatedObservationsError(6, ['year'], 'revenue'));
    const fix = repeatFixes(repeats.error, retry).find((fix) => fix.label === label);
    if (!fix) throw new Error(`Missing ${label}`);
    expect(fix).toEqual({
      label,
      undoLabel,
      calls: [
        { name: 'chartType.choose', input: { type: 'table' } },
        { name: 'data.setSummary', input: { groupby: ['year'], field: 'revenue', op } },
        retry,
      ],
    });
    expect(commands.applyAll(fix.calls, fix.undoLabel)).toBe(true);
    expect(state.history.past).toEqual([
      {
        project: original,
        label: undoLabel,
        notice: 'Removes line styles for Amazon, Apple and Alphabet. Removes end labels.',
      },
    ]);
    expect(state.history.present.chartType).toBe('bar');
    expect(readAssignment(state.history.present.spec)).toEqual({
      labels: ['year'],
      values: ['revenue'],
    });
    expect(state.history.present.spec.data.map(({ year, revenue }) => ({ year, revenue }))).toEqual(
      values.map((revenue, index) => ({ year: `${2019 + index}-01-01`, revenue })),
    );
    commands.undo();
    expect(state.history.present).toEqual(original);
  },
);

it('Sum after a refused data edit applies both changes in one undo step', () => {
  const table = pastedProject(
    dataTable([
      { region: 'West', value: 10 },
      { region: 'East', value: 20 },
    ]),
  );
  let state = editorState(table);
  const commands = createCommands(
    commandDeps({
      getState: () => state,
      dispatch: (action) => {
        state = editorReducer(state, action);
      },
      navigate: () => {},
    }),
  );
  expect(commands.apply({ name: 'chartType.choose', input: { type: 'bar' } })).toBe(true);
  const original = state.history.present;
  const retry = {
    name: 'data.setCells',
    input: { start: { row: 1, column: 'region' }, cells: [['West']] },
  } satisfies TypedOperationCall;
  expect(commands.apply(retry)).toBe(false);
  const repeats = state.notice?.repeats;
  if (!repeats) throw new Error('Expected repeated categories');
  expect(repeats.error).toEqual(new RepeatedObservationsError(1, ['region'], 'value'));
  const fix = repeatFixes(repeats.error, retry)[0];
  expect(commands.applyAll(fix.calls, fix.undoLabel)).toBe(true);
  expect(state.history.past.at(-1)).toEqual({
    project: original,
    label: 'Sum repeated categories',
  });
  expect(state.history.present.spec.data.map(({ region, value }) => ({ region, value }))).toEqual([
    { region: 'West', value: 30 },
  ]);
  commands.undo();
  expect(state.history.present).toEqual(original);
});

it('Undo of a switch restores every dropped note', () => {
  const table = pastedProject(
    dataTable([
      { date: '2019-01-01', company: 'A', value: 100 },
      { date: '2020-01-01', company: 'B', value: 200 },
    ]),
  );
  let state = editorState(table);
  const commands = createCommands(
    commandDeps({
      getState: () => state,
      dispatch: (action) => {
        state = editorReducer(state, action);
      },
      navigate: () => {},
    }),
  );
  expect(
    commands.apply({
      name: 'chartType.choose',
      input: { type: 'line', assignment: { labels: ['date'], values: ['value'] } },
    }),
  ).toBe(true);
  expect(
    commands.apply({
      name: 'annotation.add',
      input: { draft: { kind: 'text', axis: 'x', x: '2019-01-01', y: '100', text: 'First' } },
    }),
  ).toBe(true);
  expect(
    commands.apply({
      name: 'annotation.add',
      input: { draft: { kind: 'refline', axis: 'y', x: '', y: '100', text: 'Threshold' } },
    }),
  ).toBe(true);
  const original = state.history.present;
  expect(
    commands.apply({
      name: 'chartType.choose',
      input: { type: 'pie', assignment: { labels: ['company'], values: ['value'] } },
    }),
  ).toBe(true);
  const switched = chartOf(state.history.present.spec);
  if (!switched) throw new Error('Expected pie');
  expect(switched.annotations ?? []).toEqual([]);
  const notice = 'Removes the note “First” and 1 more.';
  expect(state.notice?.message).toBe(notice);
  commands.undo();
  expect(state.history.present).toEqual(original);
  expect(state.notice).toBeNull();
  commands.redo();
  expect(state.notice?.message).toBe(notice);
});
