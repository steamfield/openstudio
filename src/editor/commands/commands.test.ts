import { describe, expect, it, vi } from 'vitest';
import { chartHash, type EditorRoute, parseAppRoute } from '../../app/routes';
import { recordFor } from '../../charts/chart-record';
import { createChartSession, openChart } from '../../charts/chart-session';
import { compose } from '../../core/composition';
import type { TypedOperationCall } from '../../core/operations/registry';
import { OperationRefusedError } from '../../core/operations/types';
import {
  MAX_PROJECT_BYTES,
  newProject,
  prepareProject,
  serializeProject,
} from '../../core/project';
import { revenueSpec } from '../../samples/patterns';
import { createMemoryStore } from '../../store/memory-store';
import { pinned, titled } from '../../test/fixtures/editor-state-fixtures';
import {
  type EditorAction,
  type EditorState,
  editorReducer,
  initialEditorState,
} from '../state/state';
import { createCommands } from './commands';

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
    const calls: TypedOperationCall[] = [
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

describe('editor commands: failures that are bugs', () => {
  const motionOff: TypedOperationCall = { name: 'layout.setMotion', input: { choice: 'off' } };

  it('shows the fixed sentence and logs the operation once when the operation throws a bug', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { ...untitled, spec: null } as unknown as typeof untitled;
    const { commands, dispatched } = commandsOver(stateWith(broken));

    expect(commands.apply(motionOff)).toBe(false);

    expect(dispatched).toEqual([
      {
        type: 'noticeShown',
        message: 'This change could not be applied. Reload the page and try again.',
      },
    ]);
    expect(log.mock.calls).toEqual([['Operation layout.setMotion failed', expect.any(TypeError)]]);
    log.mockRestore();
  });

  it('logs nothing when the operation refuses the change', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const table = newProject({ type: 'table', data: [{ Rate: 5 }], columns: [{ key: 'Rate' }] });
    const { commands } = commandsOver(stateWith(table));

    expect(commands.apply(motionOff)).toBe(false);

    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });
});

describe('editor commands: library actions', () => {
  const route: EditorRoute = { name: 'data' };

  it('deletes after a refused save and lets Undo restore the last stored body', async () => {
    const store = createMemoryStore();
    const stored = titled('Stored title');
    const body = serializeProject(stored);
    const first = await store.put({ meta: recordFor(stored, null, 1), body });
    const opened = await openChart(store, first.id);
    if (opened.status !== 'ready') throw new Error('Expected to open the stored chart.');
    const session = createChartSession(store, opened);
    const last = await store.put({ meta: first, body }, { expectedRevision: first.revision });
    const local = titled('Unsaved title');
    const save = async () => (await session.save(local)).status === 'saved';
    const { deps, dispatched } = depsOver(stateWith(local));
    const notices: { message: string; undoChartId?: string }[] = [];
    const commands = createCommands({
      ...deps,
      chart: {
        store,
        id: first.id,
        route,
        isOpen: true,
        currentHash: () => chartHash(first.id, route),
        openHash: () => {
          throw new Error('Delete should return to the library.');
        },
        openLibrary: (notice) => {
          notices.push(notice);
        },
        reload: async () => {
          throw new Error('Delete should not reload the editor.');
        },
        save,
        flush: save,
      },
    });

    await commands.deleteChart();

    expect(dispatched).toEqual([]);
    expect(notices).toEqual([
      {
        message:
          'Deleted Unsaved title. Your latest edits were not saved. Undo restores the last saved version.',
        undoChartId: first.id,
      },
    ]);
    expect(await store.list()).toEqual([]);
    await store.restore(first.id);
    const restored = { meta: { ...last, revision: last.revision + 2 }, body };
    expect(await store.list()).toEqual([restored.meta]);
    expect(await store.get(first.id)).toEqual(restored);
  });

  it('copies the displayed version even after another save changes the stored chart', async () => {
    const store = createMemoryStore();
    const displayed = titled('Displayed title');
    const first = await store.put({
      meta: recordFor(displayed, null, 1),
      body: serializeProject(displayed),
    });
    const other = newProject({
      ...revenueSpec,
      chrome: { ...revenueSpec.chrome, title: 'Other tab title' },
      data: revenueSpec.data.map((row) => ({ ...row, revenue: 900 })),
    });
    const otherBody = serializeProject(other);
    const otherMeta = await store.put(
      { meta: recordFor(other, first, 2), body: otherBody },
      { expectedRevision: first.revision },
    );
    const { deps, dispatched } = depsOver(stateWith(displayed));
    let hash = chartHash(first.id, route);
    const commands = createCommands({
      ...deps,
      chart: {
        store,
        id: first.id,
        route,
        isOpen: true,
        currentHash: () => hash,
        openHash: (opened) => {
          hash = opened;
        },
        openLibrary: () => {
          throw new Error('Duplicate should open another chart.');
        },
        reload: async () => {
          throw new Error('Duplicate should not reload the editor.');
        },
        save: async () => {
          throw new Error('The editor has no pending edits.');
        },
        flush: async () => true,
      },
    });

    await commands.duplicateChart();

    expect(dispatched).toEqual([]);
    const copy = parseAppRoute(hash);
    if (copy.name !== 'chart') throw new Error('Expected to open the copy.');
    expect(copy.route).toEqual(route);
    expect(copy.id).not.toBe(first.id);
    expect(await store.get(copy.id)).toMatchObject({
      meta: { id: copy.id, title: 'Copy of Displayed title', revision: 1 },
      body: serializeProject(titled('Copy of Displayed title')),
    });
    expect(await store.get(first.id)).toEqual({ meta: otherMeta, body: otherBody });
    expect(await store.list()).toHaveLength(2);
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
    expect(action.label).toBe('Clear the title');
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
 * it opens as is over 20 MB and cannot be saved.
 */
function projectThatOpensOversize(): string {
  const source = revenueSpec.data.map((row, index) =>
    index === 0 ? { ...row, note: 'x'.repeat(11_000_000) } : row,
  );
  return JSON.stringify({ ...newProject(revenueSpec), source });
}

describe('editor commands: refused edits', () => {
  it('refuses an operation that would make a valid project too large', () => {
    const { commands, dispatched } = commandsOver(stateWith(untitled));
    expect(
      commands.apply({
        name: 'document.rename',
        input: { title: 'x'.repeat(MAX_PROJECT_BYTES) },
      }),
    ).toBe(false);
    expect(dispatched).toEqual([{ type: 'noticeShown', message: OVERSIZE_MESSAGE }]);
    expect(commands.apply({ name: 'document.rename', input: { title: 'Revenue' } })).toBe(true);
    expect(dispatched.slice(1)).toEqual([
      { type: 'operationApplied', project: titled('Revenue'), label: 'Rename to “Revenue”' },
    ]);
  });

  it('keeps the import open and changes nothing when the imported project is refused', async () => {
    const { commands, dispatched, navigated } = commandsOver(stateWith(titled('Revenue')));
    await expect(
      commands.importDocument(projectThatOpensOversize(), { mode: 'new', mapping: {} }),
    ).resolves.toEqual({ ok: false, message: OVERSIZE_MESSAGE, cause: expect.any(Error) });
    expect(dispatched).toEqual([]);
    expect(navigated).toEqual([]);
  });

  it('keeps the JSON dialog open when the edited spec is refused', async () => {
    const original = prepareProject(titled('Revenue'), [
      {
        id: 'filter',
        kind: 'filter',
        owner: 'data',
        match: 'all',
        conditions: [{ column: 'year', op: 'equals', value: String(revenueSpec.data[0].year) }],
      },
    ]);
    const open: EditorState = { ...stateWith(original), dialog: 'json' };
    const { commands, dispatched } = commandsOver(open);
    const edited = { ...original.spec, data: revenueSpec.data };
    await expect(commands.applyJson(JSON.stringify(edited))).resolves.toEqual({
      ok: false,
      message:
        'This JSON changes prepared rows. Choose Import data, then Start a new chart, to replace the source. Appearance-only edits preserve your source and preparation.',
      cause: expect.any(OperationRefusedError),
    });
    expect(dispatched).toEqual([]);
  });
});

describe('editor commands: JSON edits', () => {
  it('keeps pinned evidence when applying unchanged JSON', async () => {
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
    await commands.applyJson(JSON.stringify(original.spec));
    const edited = dispatched.reduce(editorReducer, open);
    expect(edited.history).toEqual(open.history);
    expect(edited.selection).toEqual(selection);
    expect(edited.dialog).toBeNull();
  });

  it('derives the chart type from the edited spec while keeping the source', async () => {
    const original = newProject(revenueSpec);
    const open: EditorState = { ...stateWith(original), dialog: 'json' };
    const { commands, dispatched } = commandsOver(open);
    const spec = { type: 'table', data: revenueSpec.data, columns: [{ key: 'company' }] };
    await commands.applyJson(JSON.stringify(spec));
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
    const roles = {
      x: 'year',
      y: 'revenue',
      series: 'company',
      end: '',
    };
    const spec = compose(original.spec, 'area', roles);
    const composition: TypedOperationCall = {
      name: 'chartType.compose',
      input: { type: 'area', roles },
    };
    expect(commands.apply(composition)).toBe(true);
    const changed = dispatched.reduce(editorReducer, start);
    expect(changed.history.present).toMatchObject({
      spec,
      chartType: 'area',
      source: original.source,
    });
  });
});
