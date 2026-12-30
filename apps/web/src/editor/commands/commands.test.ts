import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { OperationRefusedError } from '@openstudio/core/operations/types';
import { MAX_PROJECT_BYTES, newProject, prepareProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable, tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { describe, expect, it, vi } from 'vitest';
import type { EditorRoute } from '../../app/routes';
import { commandDeps } from '../../test/command-deps';
import { editorState as stateWith, titled } from '../../test/fixtures/editor-state-fixtures';
import { type EditorAction, type EditorState, editorReducer } from '../state/state';
import { createCommands } from './commands';

/** The editor's commands, run against a real state with the actions they send recorded. */

/** What the commands read and call over `state`, recording every action and navigation. */
function depsOver(state: EditorState) {
  const dispatched: EditorAction[] = [];
  const navigated: EditorRoute[] = [];
  const deps = {
    getState: () => state,
    dispatch: (action: EditorAction) => dispatched.push(action),
    navigate: (route: EditorRoute) => navigated.push(route),
  };
  return { deps, dispatched, navigated };
}

/** The commands over `state`, and every action and navigation they send. */
function commandsOver(state: EditorState) {
  const { deps, dispatched, navigated } = depsOver(state);
  return { commands: createCommands(commandDeps(deps)), dispatched, navigated };
}

const jsonSource = chartProject('line', {
  refine: 0,
  table: dataTable(
    [
      { year: '2023', revenue: 10, company: 'Acme' },
      { year: '2024', revenue: 20, company: 'Acme' },
    ],
    { roles: { labels: ['year'], values: ['revenue'], groupBy: ['company'] } },
  ),
});

// Authored missing title exercises the rename fallback against the same historical rows as titled().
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
    const original = newProject(tableSpec([{ Rate: 5 }]));
    const { commands, dispatched } = commandsOver(stateWith(original));
    expect(
      commands.applyAll([
        { name: 'document.rename', input: { title: 'Draft' } },
        { name: 'layout.setMotion', input: { choice: 'off' } },
      ]),
    ).toBe(false);
    expect(dispatched).toEqual([
      {
        type: 'noticeShown',
        message: 'Motion applies to charts.',
        body: 'Choose a chart type first.',
        tone: 'warning',
        refusal: true,
      },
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
        message: "That change didn't work.",
        body: 'Your chart is unchanged. If it keeps failing, download the project, then reload.',
        tone: 'danger',
        actions: ['downloadProject'],
      },
    ]);
    expect(log.mock.calls).toEqual([['Operation layout.setMotion failed', expect.any(TypeError)]]);
    log.mockRestore();
  });

  it('logs nothing when the operation refuses the change', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const table = newProject(tableSpec([{ Rate: 5 }]));
    const { commands } = commandsOver(stateWith(table));

    expect(commands.apply(motionOff)).toBe(false);

    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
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
    // Authored object title and offset are the preservation behavior under test.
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
    // Deliberately oversized authored spec exercises the download refusal.
    const huge = newProject({ ...revenueSpec, data: [{ note: 'x'.repeat(MAX_PROJECT_BYTES) }] });
    const { commands, dispatched } = commandsOver(stateWith(huge));
    commands.downloadProject();
    expect(dispatched).toEqual([
      {
        type: 'noticeShown',
        message: 'This project exceeds 20 MB.',
        body: 'Reduce the source data before saving.',
        tone: 'danger',
        actions: ['goToData', 'openJson'],
        refusal: true,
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
    expect(dispatched).toEqual([
      {
        type: 'noticeShown',
        message: 'This change would break the chart',
        body: OVERSIZE_MESSAGE,
        tone: 'warning',
        refusal: true,
      },
    ]);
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
    // Historical year/revenue rows must match titled() so JSON changes only prepared rows.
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
    const original = jsonSource;
    const open: EditorState = { ...stateWith(original), dialog: 'json' };
    const { commands, dispatched } = commandsOver(open);
    await commands.applyJson(JSON.stringify(original.spec));
    const edited = dispatched.reduce(editorReducer, open);
    expect(edited.history).toEqual(open.history);
    expect(edited.selectionResets).toBe(open.selectionResets);
    expect(edited.dialog).toBeNull();
  });

  it('derives the chart type from the edited spec while keeping the source', async () => {
    const original = jsonSource;
    const open: EditorState = { ...stateWith(original), dialog: 'json' };
    const { commands, dispatched } = commandsOver(open);
    // Authored JSON removes the chart encoding and keeps only the company column.
    const spec = { type: 'table', data: original.spec.data, columns: [{ key: 'company' }] };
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
    const original = jsonSource;
    const start = stateWith(original);
    const { commands, dispatched } = commandsOver(start);
    const spec = chartTypeDef('stacked-area')!.build(original.spec, {
      labels: ['year'],
      values: ['revenue'],
      groupBy: ['company'],
    });
    const composition: TypedOperationCall = {
      name: 'chartType.choose',
      input: {
        type: 'stacked-area',
        assignment: { labels: ['year'], values: ['revenue'], groupBy: ['company'] },
      },
    };
    expect(commands.apply(composition)).toBe(true);
    const changed = dispatched.reduce(editorReducer, start);
    expect(changed.history.present.spec).toEqual(spec);
    expect(changed.history.present).toMatchObject({
      chartType: 'stacked-area',
      source: original.source,
    });
  });
});

describe('exports without an open chart', () => {
  it.each<{
    command: 'exportImage' | 'downloadEmbed' | 'openTestEmbed';
    message: string;
    label: string;
  }>([
    {
      command: 'exportImage',
      message: "The image couldn't be made. Try again, or export SVG.",
      label: 'Export failed.',
    },
    {
      command: 'downloadEmbed',
      label: 'Embed export failed.',
      message: "The embed couldn't be made. Try again.",
    },
    {
      command: 'openTestEmbed',
      label: 'Embed export failed.',
      message: "The embed couldn't be made. Try again.",
    },
  ])(
    'refuses $command instead of omitting the theme store',
    async ({ command, message, label }) => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const { commands, dispatched } = commandsOver(stateWith(untitled));
        expect(await commands[command]()).toEqual({ tone: 'danger', message });
        expect(dispatched).toEqual([{ type: 'exportStarted' }, { type: 'exportStopped' }]);
        expect(error.mock.calls).toEqual([
          [label, new Error('A chart must be open to export its fonts.')],
        ]);
      } finally {
        error.mockRestore();
      }
    },
  );
});
