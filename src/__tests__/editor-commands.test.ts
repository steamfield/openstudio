import { describe, expect, it } from 'vitest';
import { createDraftSession } from '../drafts';
import { createCommands } from '../editor/commands';
import { type EditorAction, type EditorState, initialEditorState } from '../editor/state';
import { revenueSpec } from '../patterns';
import { MAX_PROJECT_BYTES, newProject } from '../project';
import { titled } from './editor-state-fixtures';

/** The editor's commands, run against a real state with the actions they send recorded. */

/** The initial state with `project` as the present document. */
function stateWith(project: EditorState['history']['present']): EditorState {
  return { ...initialEditorState(), history: { past: [], present: project, future: [] } };
}

/** The commands over `state`, and every action they dispatch. */
function commandsOver(state: EditorState) {
  const dispatched: EditorAction[] = [];
  const commands = createCommands({
    getState: () => state,
    dispatch: (action) => dispatched.push(action),
    navigate: () => {},
    preview: { current: null },
    drafts: createDraftSession(),
  });
  return { commands, dispatched };
}

const untitled = newProject({
  ...revenueSpec,
  chrome: { ...revenueSpec.chrome, title: undefined },
});

describe('editor commands: rename', () => {
  it('leaves an untitled document alone when the Name field keeps its seeded text', () => {
    const { commands, dispatched } = commandsOver(stateWith(untitled));
    commands.rename('Untitled visualization');
    expect(dispatched).toEqual([]);
  });

  it('leaves an untitled document alone when the Name field is cleared', () => {
    const { commands, dispatched } = commandsOver(stateWith(untitled));
    commands.rename('');
    expect(dispatched).toEqual([]);
  });

  it('writes an empty title over an existing one', () => {
    const { commands, dispatched } = commandsOver(stateWith(titled('Revenue')));
    commands.rename('');
    expect(dispatched).toHaveLength(1);
    const [action] = dispatched;
    if (action.type !== 'specChanged') throw new Error('Expected a specChanged action.');
    expect(action.spec.chrome?.title).toBe('');
  });

  it('leaves a titled document alone when the title is unchanged', () => {
    const { commands, dispatched } = commandsOver(stateWith(titled('Revenue')));
    commands.rename('Revenue');
    expect(dispatched).toEqual([]);
  });

  it('sets a new string title', () => {
    const { commands, dispatched } = commandsOver(stateWith(titled('Revenue')));
    commands.rename('Revenue by year');
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]).toMatchObject({ type: 'specChanged' });
    const [action] = dispatched;
    if (action.type !== 'specChanged') throw new Error('Expected a specChanged action.');
    expect(action.spec.chrome?.title).toBe('Revenue by year');
  });

  it('keeps the object form and its other fields when the title is an object', () => {
    const offset = { dx: 4, dy: 0 };
    const project = newProject({
      ...revenueSpec,
      chrome: { ...revenueSpec.chrome, title: { text: 'Revenue', offset } },
    });
    const { commands, dispatched } = commandsOver(stateWith(project));
    commands.rename('Revenue by year');
    expect(dispatched).toHaveLength(1);
    const [action] = dispatched;
    if (action.type !== 'specChanged') throw new Error('Expected a specChanged action.');
    expect(action.spec.chrome?.title).toEqual({ text: 'Revenue by year', offset });
  });
});

describe('editor commands: downloadProject', () => {
  it('explains in a danger notice when the project is too large to download', () => {
    const huge = newProject({ ...revenueSpec, data: [{ note: 'x'.repeat(MAX_PROJECT_BYTES) }] });
    const { commands, dispatched } = commandsOver(stateWith(huge));
    commands.downloadProject();
    expect(dispatched).toEqual([
      {
        type: 'noticeShown',
        message: 'This project exceeds 20 MB. Reduce the source data before saving.',
        tone: 'danger',
      },
    ]);
  });
});
