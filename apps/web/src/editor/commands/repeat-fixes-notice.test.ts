import { commandDeps } from '../../test/command-deps';
/** Repeat recovery notices distinguish retryable edits from Refine refusals. */

import { RepeatedObservationsError } from '@openstudio/core/composition';
import { newChartFromText } from '@openstudio/core/new-chart';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { expect, it } from 'vitest';
import { type EditorState, editorReducer, initialEditorState } from '../state/state';
import { createCommands } from './commands';

it('keeps Refine refusals plain while Data refusals carry the edit to retry', () => {
  const table = newChartFromText('region,product,sales\nWest,A,2\nEast,A,3\nNorth,B,4');
  let state: EditorState = {
    ...initialEditorState(),
    history: { past: [], present: table, future: [] },
  };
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
