/** Repeat recovery notices distinguish retryable edits from Refine refusals. */
import { RepeatedObservationsError } from '@openstudio/core/composition';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { commandDeps } from '../../test/command-deps';
import { editorState } from '../../test/fixtures/editor-state-fixtures';
import { editorReducer } from '../state/state';
import { createCommands } from './commands';

it('keeps Refine refusals plain while Data refusals carry the edit to retry', () => {
  const table = pastedProject(
    dataTable([
      { region: 'West', product: 'A', sales: 2 },
      { region: 'East', product: 'A', sales: 3 },
      { region: 'North', product: 'B', sales: 4 },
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
      input: { type: 'bar', assignment: { labels: ['region'], values: ['sales'] } },
    }),
  ).toBe(true);
  const original = state.history;
  expect(commands.apply({ name: 'axis.setField', input: { axis: 'y', field: 'product' } })).toBe(
    false,
  );
  expect(state.notice).toEqual({
    tone: 'warning',
    source: 'command',
    message: '1 category repeats.',
    body: 'Choose fields that tell them apart, or set a Summary on the Data step.',
  });
  expect(state.history).toEqual(original);
  const retry = {
    name: 'data.setCells',
    input: { start: { row: 1, column: 'region' }, cells: [['West']] },
  } satisfies TypedOperationCall;
  expect(commands.apply(retry)).toBe(false);
  expect(state.notice).toEqual({
    tone: 'warning',
    source: 'command',
    message: '1 category repeats.',
    body: 'Sum them, average them, or show a table.',
    repeats: { error: new RepeatedObservationsError(1, ['region'], 'sales'), retry },
  });
  expect(state.history).toEqual(original);
});
