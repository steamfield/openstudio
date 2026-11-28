import { describe, expect, it } from 'vitest';
import { compose } from '../core/composition';
import type { OperationCall } from '../core/operations/types';
import { MAX_PROJECT_BYTES, newProject } from '../core/project';
import { createDraftSession } from '../drafts';
import { createCommands } from '../editor/commands';
import { applyJson, type DocumentEdits } from '../editor/importing';
import type { EditorRoute } from '../editor/routes';
import {
  type EditorAction,
  type EditorState,
  editorReducer,
  initialEditorState,
} from '../editor/state';
import { revenueSpec } from '../patterns';
import { pinned, titled } from './editor-state-fixtures';

/** The editor's commands, run against a real state with the actions they send recorded. */

/** The initial state with `project` as the present document. */
function stateWith(project: EditorState['history']['present']): EditorState {
  return { ...initialEditorState(), history: { past: [], present: project, future: [] } };
}

/** What the commands read and call over `state`, recording every action and navigation. */
function depsOver(state: EditorState) {
  const dispatched: EditorAction[] = [];
  const navigated: EditorRoute[] = [];
  const deps = {
    getState: () => state,
    dispatch: (action: EditorAction) => dispatched.push(action),
    navigate: (route: EditorRoute) => navigated.push(route),
    preview: { current: null },
    drafts: createDraftSession(),
  };
  return { deps, dispatched, navigated };
}

/** The commands over `state`, and every action and navigation they send. */
function commandsOver(state: EditorState) {
  const { deps, dispatched, navigated } = depsOver(state);
  return { commands: createCommands(deps), dispatched, navigated };
}

const untitled = newProject({
  ...revenueSpec,
  chrome: { ...revenueSpec.chrome, title: undefined },
});

describe('editor commands: operation batches', () => {
  it.each([
    ['Apply preparation', 'Apply preparation'],
    [undefined, 'Rename to “Draft”'],
  ])('applies ordered calls with one undo step (label override: %s)', (label, expected) => {
    const original = titled('Original');
    const start = stateWith(original);
    const { commands, dispatched } = commandsOver(start);
    const calls: OperationCall[] = [
      { name: 'document.rename', input: { title: 'Draft' } },
      { name: 'layout.setMotion', input: { choice: 'off' } },
      { name: 'document.rename', input: { title: 'Final' } },
    ];

    expect(commands.applyAll(calls, label)).toBe(true);
    expect(dispatched).toEqual([
      {
        type: 'operationApplied',
        project: {
          ...original,
          spec: {
            ...original.spec,
            animation: false,
            chrome: { ...original.spec.chrome, title: 'Final' },
          },
        },
        label: expected,
      },
    ]);
    const edited = dispatched.reduce(editorReducer, start);
    expect(editorReducer(edited, { type: 'undone' }).history.present).toEqual(original);
  });

  it('discards earlier changes when a later call refuses', () => {
    const original = newProject({ type: 'table', data: [{ Rate: 5 }], columns: [{ key: 'Rate' }] });
    const { commands, dispatched } = commandsOver(stateWith(original));
    expect(
      commands.applyAll([
        { name: 'document.rename', input: { title: 'Draft' } },
        { name: 'layout.setMotion', input: { choice: 'off' } },
      ]),
    ).toBe(false);
    expect(dispatched).toEqual([
      { type: 'noticeShown', message: 'Motion applies to charts. Choose a chart type first.' },
    ]);
  });

  it('accepts an empty batch without dispatching', () => {
    const { commands, dispatched } = commandsOver(stateWith(untitled));
    expect(commands.applyAll([])).toBe(true);
    expect(dispatched).toEqual([]);
  });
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
    if (action.type !== 'operationApplied') throw new Error('Expected an operationApplied action.');
    expect(action.project.spec.chrome?.title).toBe('');
    expect(action.label).toBe('Rename to “”');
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
    const [action] = dispatched;
    if (action.type !== 'operationApplied') throw new Error('Expected an operationApplied action.');
    expect(action.project.spec.chrome?.title).toBe('Revenue by year');
    expect(action.label).toBe('Rename to “Revenue by year”');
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
    if (action.type !== 'operationApplied') throw new Error('Expected an operationApplied action.');
    expect(action.project.spec.chrome?.title).toEqual({ text: 'Revenue by year', offset });
    expect(action.label).toBe('Rename to “Revenue by year”');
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

const OVERSIZE_MESSAGE = 'This project exceeds 20 MB. Reduce the source data before saving.';

/**
 * A saved project under the 20 MB import limit whose source rows carry an 11 MB
 * note. Opening it prepares those rows into the chart as well, so the project
 * it opens as is over 20 MB and cannot be committed.
 */
function projectThatOpensOversize(): string {
  const source = revenueSpec.data.map((row, index) =>
    index === 0 ? { ...row, note: 'x'.repeat(11_000_000) } : row,
  );
  return JSON.stringify({ ...newProject(revenueSpec), source });
}

describe('editor commands: refused commits', () => {
  it('reports a refused commit with false and a notice, and an accepted one with true', () => {
    const huge = newProject({ ...revenueSpec, data: [{ note: 'x'.repeat(MAX_PROJECT_BYTES) }] });
    const { commands, dispatched } = commandsOver(stateWith(untitled));
    expect(commands.commit(huge)).toBe(false);
    expect(dispatched).toEqual([{ type: 'noticeShown', message: OVERSIZE_MESSAGE }]);
    expect(commands.commit(titled('Revenue'))).toBe(true);
    expect(dispatched.at(-1)).toMatchObject({ type: 'projectCommitted' });
  });

  it('keeps the import open and changes nothing when the imported project is refused', () => {
    const { commands, dispatched, navigated } = commandsOver(stateWith(titled('Revenue')));
    expect(() =>
      commands.importDocument(projectThatOpensOversize(), { mode: 'new', mapping: {} }),
    ).toThrow(OVERSIZE_MESSAGE);
    expect(dispatched).toEqual([]);
    expect(navigated).toEqual([]);
  });

  it('keeps the JSON dialog open when the edited spec is refused', () => {
    const { deps, dispatched } = depsOver(stateWith(titled('Revenue')));
    const refusing: DocumentEdits = {
      commit() {
        throw new Error('Refused commit.');
      },
      change() {
        throw new Error('Refused change.');
      },
    };
    const edited = { ...titled('Revenue').spec, chrome: { title: 'Revenue by year' } };
    expect(() => applyJson(deps, refusing, JSON.stringify(edited))).toThrow('Refused change.');
    expect(dispatched).toEqual([]);
  });
});

describe('editor commands: JSON edits', () => {
  it('keeps pinned evidence when applying unchanged JSON', () => {
    const original = newProject(revenueSpec);
    const selection: EditorState['selection'] = {
      ...pinned,
      pinned: [
        {
          observation: 'amazon_20190101',
          datum: original.source[0],
          persistent: true,
          state: 'visible',
        },
      ],
    };
    const open: EditorState = { ...stateWith(original), dialog: 'json', selection };
    const { commands, dispatched } = commandsOver(open);
    commands.applyJson(JSON.stringify(original.spec));
    const edited = dispatched.reduce(editorReducer, open);
    expect(edited.history).toEqual(open.history);
    expect(edited.selection).toEqual(selection);
    expect(edited.dialog).toBeNull();
  });

  it('derives the chart type from the edited spec while keeping the source', () => {
    const original = newProject(revenueSpec);
    const open: EditorState = { ...stateWith(original), dialog: 'json' };
    const { commands, dispatched } = commandsOver(open);
    const spec = { type: 'table', data: revenueSpec.data, columns: [{ key: 'company' }] };
    commands.applyJson(JSON.stringify(spec));
    const edited = dispatched.reduce(editorReducer, open);
    expect(edited.history.present).toMatchObject({
      chartType: 'table',
      spec,
      source: original.source,
    });
    expect(edited.dialog).toBeNull();
    expect(editorReducer(edited, { type: 'undone' }).history.present).toEqual(original);
  });
});

describe('editor commands: chart type edits', () => {
  it('records the new chart type when a composition changes', () => {
    const original = newProject(revenueSpec);
    const start = stateWith(original);
    const { commands, dispatched } = commandsOver(start);
    const spec = compose(original.spec, 'area', {
      x: 'year',
      y: 'revenue',
      series: 'company',
      end: '',
    });
    expect(commands.change(spec)).toBe(true);
    const changed = dispatched.reduce(editorReducer, start);
    expect(changed.history.present).toMatchObject({
      spec,
      chartType: 'area',
      source: original.source,
    });
  });
});
