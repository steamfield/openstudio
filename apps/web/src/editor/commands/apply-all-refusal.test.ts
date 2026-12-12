/** Batch refusals stay with the control that requested the edit. */
import { newProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { commandDeps } from '../../test/command-deps';
import { editorState } from '../../test/fixtures/editor-state-fixtures';
import type { EditorAction } from '../state/state';
import { createCommands } from './commands';

it('reports a refused batch to its caller without dispatching a notice or partial edit', () => {
  const project = newProject(tableSpec([{ Value: 10 }]));
  const state = editorState(project);
  const dispatched: EditorAction[] = [];
  const messages: string[] = [];
  const commands = createCommands(
    commandDeps({
      getState: () => state,
      dispatch: (action) => dispatched.push(action),
      navigate: () => {},
    }),
  );
  expect(
    commands.applyAll(
      [
        { name: 'document.rename', input: { title: 'Draft' } },
        { name: 'layout.setMotion', input: { choice: 'off' } },
      ],
      'Edit chart',
      (message) => messages.push(message),
    ),
  ).toBe(false);
  expect(messages).toEqual(['Motion applies to charts. Choose a chart type first.']);
  expect(dispatched).toEqual([]);
});
