/** Exercises editor state transitions for notices, saving, selection and dialogs. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { describe, expect, it } from 'vitest';
import {
  diagnostic,
  patch,
  run,
  titled,
  withHistory,
} from '../../test/fixtures/editor-state-fixtures';
import { selectActionVariant, selectPrimaryAction } from './selectors';
import { type EditorAction, type EditorState, editorReducer, initialEditorState } from './state';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

describe('editor state: canvas, dialogs, saving and notices', () => {
  it('entering Annotate clears the preview year', () => {
    const start = { ...initialEditorState(), previewYear: '2021' };
    expect(
      run(start, { type: 'routeChanged', route: { name: 'visualize', tab: 'annotate' } })
        .previewYear,
    ).toBeNull();
    expect(
      run(start, { type: 'routeChanged', route: { name: 'visualize', tab: 'refine' } }).previewYear,
    ).toBe('2021');
  });

  it('remembers the last Visualize tab across Data and Publish', () => {
    const annotate = run(initialEditorState(), {
      type: 'routeChanged',
      route: { name: 'visualize', tab: 'annotate' },
    });
    expect(annotate.visualizeTab).toBe('annotate');
    const away = run(
      annotate,
      { type: 'routeChanged', route: { name: 'data' } },
      { type: 'routeChanged', route: { name: 'publish' } },
    );
    expect(away.visualizeTab).toBe('annotate');
  });

  it('opens and closes the dialogs', () => {
    const fix = run(initialEditorState(), { type: 'fixPreviewed', patch });
    expect(fix).toMatchObject({ dialog: 'fix', patch });
    expect(run(fix, { type: 'dialogClosed' })).toMatchObject({ dialog: null, patch: null });
    for (const dialog of ['import', 'json'] as const)
      expect(run(initialEditorState(), { type: 'dialogOpened', dialog }).dialog).toBe(dialog);
  });

  it('tracks the save from pending to saved or failed', () => {
    const pending = run(initialEditorState(), { type: 'saveScheduled' });
    expect(pending.saveStatus).toBe('pending');
    expect(run(pending, { type: 'saveSucceeded' }).saveStatus).toBe('saved');
    const failed = run(pending, {
      type: 'saveFailed',
      kind: 'failed',
      message: 'This browser could not save.',
    });
    expect(failed.saveStatus).toBe('failed');
    expect(failed.notice).toEqual({
      tone: 'danger',
      message: 'This browser could not save.',
      source: 'save',
      kind: 'failed',
    });
  });

  it('shows notices as info by default and dismisses them', () => {
    const shown = run(initialEditorState(), {
      type: 'noticeShown',
      message: 'Ready.',
      tone: 'info',
    });
    expect(shown.notice).toEqual({ tone: 'info', message: 'Ready.', source: 'command' });
    const danger = run(shown, { type: 'noticeShown', message: 'Failed.', tone: 'danger' });
    expect(danger.notice).toEqual({ tone: 'danger', message: 'Failed.', source: 'command' });
    expect(run(danger, { type: 'noticeDismissed' }).notice).toBeNull();
  });

  it('marks an export in progress and shows its outcome', () => {
    const initial = run(initialEditorState(), {
      type: 'noticeShown',
      message: 'Keep this notice.',
      tone: 'info',
    });
    const started = run(initial, { type: 'exportStarted' });
    expect(started.exporting).toBe(true);
    expect(run(started, { type: 'exportStopped' })).toEqual({ ...started, exporting: false });
    const ended = run(started, { type: 'exportEnded', message: 'Your SVG export is ready.' });
    expect(ended.exporting).toBe(false);
    expect(ended.notice).toEqual({
      tone: 'info',
      message: 'Your SVG export is ready.',
      source: 'export',
    });
  });

  it('keeps a failed save as the notice source when the next save starts or succeeds', () => {
    const failed = run(initialEditorState(), {
      type: 'saveFailed',
      kind: 'failed',
      message: 'Not saved.',
    });
    const next = run(failed, { type: 'saveScheduled' }, { type: 'saveSucceeded' });
    expect(next.saveStatus).toBe('saved');
    expect(next.notice?.source).toBe('save');
  });

  it('keeps the showing notice when the save fails again the same way, so it is not announced again', () => {
    const failed = run(initialEditorState(), {
      type: 'saveFailed',
      kind: 'failed',
      message: 'Not saved.',
    });
    const again = run(
      failed,
      { type: 'saveScheduled' },
      { type: 'saveFailed', kind: 'failed', message: 'Not saved.' },
    );
    expect(again.saveStatus).toBe('failed');
    expect(again.notice).toBe(failed.notice);
  });

  it.each<[string, EditorAction[]]>([
    ['with a new message', [{ type: 'saveFailed', kind: 'failed', message: 'Storage is full.' }]],
    [
      'after the notice was dismissed',
      [{ type: 'noticeDismissed' }, { type: 'saveFailed', kind: 'failed', message: 'Not saved.' }],
    ],
    [
      'after another notice replaced it',
      [
        { type: 'noticeShown', message: 'Not saved.', tone: 'info' },
        { type: 'saveFailed', kind: 'failed', message: 'Not saved.' },
      ],
    ],
  ])('shows a new failed-save notice %s', (_case, actions) => {
    const failed = run(initialEditorState(), {
      type: 'saveFailed',
      kind: 'failed',
      message: 'Not saved.',
    });
    const next = run(failed, ...actions);
    expect(next.notice).not.toBe(failed.notice);
    const { message } = actions.at(-1) as { message: string };
    expect(next.notice).toEqual({ tone: 'danger', message, source: 'save', kind: 'failed' });
  });

  it('records a render failure and clears it on recovery', () => {
    const failed = run(initialEditorState(), {
      type: 'renderFailed',
      message: 'Scale domain is not finite.',
    });
    expect(failed.renderError).toBe('Scale domain is not finite.');
    const recovered = run(failed, { type: 'renderRecovered' });
    expect(recovered.renderError).toBeNull();
    expect(recovered).toEqual({ ...failed, renderError: null });
  });

  it('returns the same state when the chart recovers without an error', () => {
    const start = initialEditorState();
    expect(run(start, { type: 'renderRecovered' })).toBe(start);
  });

  it.each<[keyof EditorState, EditorAction, unknown]>([
    ['width', { type: 'widthChanged', width: 500 }, 500],
    ['previewWidth', { type: 'previewWidthChanged', width: 501 }, 501],
    ['replay', { type: 'replayed' }, 1],
    ['dataView', { type: 'dataViewChanged', view: 'prepared' }, 'prepared'],
    [
      'imageOptions',
      {
        type: 'imageOptionsChanged',
        options: {
          format: 'svg',
          size: { preset: 'chart' },
          scale: 1,
          background: 'transparent',
          chartOnly: true,
        },
      },
      {
        format: 'svg',
        size: { preset: 'chart' },
        scale: 1,
        background: 'transparent',
        chartOnly: true,
      },
    ],
    ['question', { type: 'questionChanged', question: 'change' }, 'change'],
    ['roles', { type: 'rolesChanged', roles: { time: 'year' } }, { time: 'year' }],
    ['diagnostics', { type: 'diagnosticsChanged', diagnostics: [diagnostic] }, [diagnostic]],
    ['renderError', { type: 'renderFailed', message: 'Cannot draw.' }, 'Cannot draw.'],
  ])('%s changes alone', (field, action, value) => {
    const start = initialEditorState();
    expect(run(start, action)).toEqual({ ...start, [field]: value });
  });

  it('keeps the same state object when the measured preview width is unchanged', () => {
    const state = initialEditorState();
    expect(run(state, { type: 'previewWidthChanged', width: state.previewWidth })).toBe(state);
  });

  it('counts replays up', () => {
    expect(run(initialEditorState(), { type: 'replayed' }, { type: 'replayed' }).replay).toBe(2);
  });

  it('never mutates the state it is given', () => {
    const actions: EditorAction[] = [
      { type: 'chartOpened', project: titled('Opened'), revision: 1 },
      { type: 'operationApplied', project: titled('Committed'), label: 'Rename to “Committed”' },
      {
        type: 'operationApplied',
        project: newProject({ ...revenueSpec, watermark: true }),
        label: 'Show the watermark',
      },
      { type: 'undone' },
      { type: 'redone' },
      { type: 'imported' },
      { type: 'partSelected', part: { kind: 'annotation', id: 'n1' } },
      { type: 'partDeselected', part: { kind: 'annotation', id: 'n1' } },
      { type: 'placementReported', ids: ['n1'] },
      { type: 'questionChanged', question: 'change' },
      { type: 'rolesChanged', roles: { time: 'year' } },
      { type: 'widthChanged', width: 320 },
      { type: 'previewWidthChanged', width: 501 },
      { type: 'replayed' },
      { type: 'previewYearChanged', year: '2021' },
      { type: 'diagnosticsChanged', diagnostics: [diagnostic] },
      { type: 'renderFailed', message: 'Cannot draw.' },
      { type: 'renderRecovered' },
      { type: 'dataViewChanged', view: 'prepared' },
      {
        type: 'imageOptionsChanged',
        options: {
          format: 'png',
          size: { preset: 'chart' },
          scale: 2,
          background: 'theme',
          chartOnly: false,
        },
      },
      { type: 'exportStarted' },
      { type: 'exportStopped' },
      { type: 'exportEnded', message: 'Done.' },
      { type: 'dialogOpened', dialog: 'json' },
      { type: 'fixPreviewed', patch },
      { type: 'dialogClosed' },
      { type: 'noticeShown', message: 'Note.', tone: 'info' },
      { type: 'noticeDismissed' },
      { type: 'saveScheduled' },
      { type: 'saveSucceeded' },
      { type: 'saveFailed', kind: 'failed', message: 'Failed.' },
      { type: 'routeChanged', route: { name: 'visualize', tab: 'layout' } },
    ];
    const start = {
      ...withHistory(titled('Before'), titled('After')),
      renderError: 'Cannot draw.',
    };
    const snapshot = structuredClone(start);
    deepFreeze(start);
    for (const action of actions) expect(() => editorReducer(start, action)).not.toThrow();
    expect(start).toEqual(snapshot);
  });
});

describe('selected chart parts', () => {
  const part = { kind: 'annotation', id: 'n1' } as const;
  it('selects once and preserves identity for the same stable part', () => {
    const start = initialEditorState();
    const selected = run(start, { type: 'partSelected', part });
    expect(selected).toEqual({ ...start, selectedPart: part });
    expect(run(selected, { type: 'partSelected', part: { ...part } })).toBe(selected);
    expect(
      run(selected, { type: 'partDeselected', part: { kind: 'annotation', id: 'other' } }),
    ).toBe(selected);
    expect(run(selected, { type: 'partDeselected', part: { ...part } })).toEqual({
      ...selected,
      selectedPart: null,
    });
  });
  it('a repeated canvas selection clears an assistant mark once', () => {
    const selected = run(initialEditorState(), { type: 'partSelected', part });
    const marked = {
      ...selected,
      markedChange: {
        operation: 'axis.setTitle' as const,
        key: 'press',
        replyId: 'reply',
        changeIndex: 0,
        ref: 'axis:y',
      },
    };
    const cleared = run(marked, { type: 'partSelected', part });
    expect(cleared).toEqual(selected);
    expect(run(cleared, { type: 'partSelected', part })).toBe(cleared);
  });
  it('preserves identity for the same ordered placement report', () => {
    const start = initialEditorState();
    const placed = run(start, { type: 'placementReported', ids: ['a', 'b'] });
    expect(placed).toEqual({ ...start, unplaced: ['a', 'b'] });
    expect(run(placed, { type: 'placementReported', ids: ['a', 'b'] })).toBe(placed);
    expect(run(placed, { type: 'placementReported', ids: ['b', 'a'] })).toEqual({
      ...placed,
      unplaced: ['b', 'a'],
    });
    expect(run(placed, { type: 'placementReported', ids: [] })).toEqual({
      ...placed,
      unplaced: [],
    });
  });
  it('clears parts and placement when a chart is opened or imported', () => {
    const start = { ...initialEditorState(), selectedPart: part, unplaced: ['n1'] };
    for (const action of [
      { type: 'chartOpened', project: newProject(revenueSpec), revision: 1 },
      { type: 'imported' },
    ] as const) {
      expect(run(start, action)).toMatchObject({ selectedPart: null, unplaced: [] });
    }
  });
});
it('keeps equal drawn ticks by identity and stores changed bounds', () => {
  const state = { ...initialEditorState(), drawnTicks: { y: { first: 0, last: 600, count: 4 } } };
  expect(
    editorReducer(state, {
      type: 'ticksReported',
      ticks: { y: { first: 0, last: 600, count: 4 } },
    }),
  ).toBe(state);
  const ticks = { y: { first: 0, last: 700, count: 4 } };
  expect(editorReducer(state, { type: 'ticksReported', ticks })).toEqual({
    ...state,
    drawnTicks: ticks,
  });
});

it('records a stopped store until a request resumes without dropping the edited document', () => {
  const state = withHistory(titled('Saved'), titled('Unsaved'));
  const stopped = run(state, { type: 'storeStopped' });
  expect(stopped).toEqual({ ...state, storeStopped: true });
  const failed = run(stopped, { type: 'saveStopped', signedOut: true });
  expect(failed).toEqual({
    ...stopped,
    signedOut: true,
    saveStatus: 'failed',
    saveFailureKind: 'failed',
    notice: null,
  });
  expect(selectPrimaryAction(failed, { name: 'visualize', tab: 'refine' })).toBe('proceed');
  const pending = run(failed, { type: 'saveScheduled' });
  expect(pending).toEqual({ ...failed, saveStatus: 'pending' });
  const resumed = run(pending, { type: 'storeResumed' });
  expect(resumed).toEqual({ ...pending, storeStopped: false, signedOut: false });
  expect(run(resumed, { type: 'saveSucceeded' })).toEqual({
    ...resumed,
    saveStatus: 'saved',
    saveFailureKind: null,
    unsavedSince: null,
  });
});

it('opening a chart clears the stopped session state', () => {
  const state: EditorState = {
    ...withHistory(titled('Saved'), titled('Unsaved')),
    saveStatus: 'failed',
    saveFailureKind: 'failed',
  };
  const stopped = run(state, { type: 'saveStopped', signedOut: true });
  const action: EditorAction = { type: 'chartOpened', project: titled('Opened'), revision: 1 };
  expect(run(stopped, action)).toEqual(run(state, action));
});

it('importing into the open chart keeps the signed-out state, since the store is still stopped', () => {
  const stopped = run(withHistory(titled('Saved'), titled('Unsaved')), {
    type: 'saveStopped',
    signedOut: true,
  });
  const imported = run(stopped, { type: 'imported' });
  expect([imported.storeStopped, imported.signedOut]).toEqual([true, true]);
});

it('an ordinary stopped save replaces the signed-out reason', () => {
  const stopped = run(initialEditorState(), { type: 'saveStopped', signedOut: true });
  expect(run(stopped, { type: 'saveStopped', signedOut: false })).toEqual({
    ...stopped,
    signedOut: false,
  });
});

it('a forbidden retry replaces the signed-out notice with the failed-save sentence', () => {
  const stopped = run(initialEditorState(), { type: 'saveStopped', signedOut: true });
  expect(
    run(
      stopped,
      { type: 'storeResumed' },
      {
        type: 'saveFailed',
        kind: 'failed',
        message: 'Your role does not allow this.',
      },
    ),
  ).toEqual({
    ...stopped,
    storeStopped: false,
    signedOut: false,
    notice: {
      tone: 'danger',
      source: 'save',
      kind: 'failed',
      message: 'Your role does not allow this.',
    },
  });
});

it('records folder conflict copy from the save location', () => {
  const state = initialEditorState();
  const current = chartFixture('conflict').meta;
  expect(
    run(state, { type: 'saveConflicted', current, location: { kind: 'folder', path: '/charts' } }),
  ).toEqual({
    ...state,
    saveStatus: 'conflict',
    saveFailureKind: null,
    notice: {
      tone: 'danger',
      source: 'conflict',
      message: "This chart's file was changed outside this tab.",
    },
  });
});

it('shows an unrelated failed-save notice even while the store is stopped', () => {
  const state = { ...withHistory(titled('Saved'), titled('Unsaved')), storeStopped: true };
  expect(
    run(state, {
      type: 'saveFailed',
      kind: 'failed',
      message: 'The edit lock was lost. Your edits were not saved.',
    }),
  ).toEqual({
    ...state,
    saveStatus: 'failed',
    saveFailureKind: 'failed',
    notice: {
      tone: 'danger',
      source: 'save',
      kind: 'failed',
      message: 'The edit lock was lost. Your edits were not saved.',
    },
  });
});

it('repeated availability actions preserve the state object', () => {
  const initial = initialEditorState();
  expect(run(initial, { type: 'storeResumed' })).toBe(initial);
  const stopped = run(initial, { type: 'storeStopped' });
  expect(stopped).toEqual({ ...initial, storeStopped: true });
  expect(run(stopped, { type: 'storeStopped' })).toBe(stopped);
  const resumed = run(stopped, { type: 'storeResumed' });
  expect(resumed).toEqual(initial);
  expect(run(resumed, { type: 'storeResumed' })).toBe(resumed);
});

describe('assistant setup primary action', () => {
  it('demotes every candidate while setup is visible and restores the previous priority', () => {
    const states = [
      initialEditorState(),
      {
        ...initialEditorState(),
        history: { past: [], present: newProject({ ...revenueSpec, data: [] }), future: [] },
      },
      run(initialEditorState(), { type: 'saveFailed', kind: 'full', message: 'Out of space.' }),
    ];
    const routes = [
      { name: 'visualize', tab: 'refine' },
      { name: 'publish' },
      { name: 'data' },
    ] as const;
    for (const state of states) {
      const visible = run(state, { type: 'assistantSetupVisibilityChanged', visible: true });
      expect(visible).toEqual({ ...state, assistantSetupVisible: true });
      expect(
        routes.map((route) => {
          const primary = selectPrimaryAction(visible, route);
          return (['proceed', 'export', 'goToData', 'downloadProject'] as const).map((candidate) =>
            selectActionVariant(primary, candidate),
          );
        }),
      ).toEqual(
        Array.from({ length: 3 }, () => ['secondary', 'secondary', 'secondary', 'secondary']),
      );
      expect(run(visible, { type: 'assistantSetupVisibilityChanged', visible: false })).toEqual(
        state,
      );
    }
  });
  it('resets setup visibility on chart open and import, and preserves it through outside edits and history', () => {
    const state = run(initialEditorState(), {
      type: 'assistantSetupVisibilityChanged',
      visible: true,
    });
    const project = titled('Replacement');
    expect(run(state, { type: 'chartOpened', project, revision: 1 }).assistantSetupVisible).toBe(
      false,
    );
    expect(run(state, { type: 'imported' }).assistantSetupVisible).toBe(false);
    const outside = run(state, {
      type: 'outsideChartChanged',
      project,
      base: state.history.present,
    });
    expect(outside.assistantSetupVisible).toBe(true);
    const undone = run(outside, { type: 'undone' });
    expect(undone.assistantSetupVisible).toBe(true);
    expect(run(undone, { type: 'redone' }).assistantSetupVisible).toBe(true);
  });
});

it('records the outside member in the complete Undo step', () => {
  const state = initialEditorState();
  const base = state.history.present;
  const project = titled('Saved by Bea');
  const next = run(state, {
    type: 'outsideChartChanged',
    base,
    project,
    editor: { id: 'bea', name: 'Bea' },
  });
  expect(next.history).toEqual({
    past: [{ project: base, label: 'Change by Bea' }],
    present: project,
    future: [],
  });
});

it('names the member from conflict metadata and clears the notice when another chart opens', () => {
  const state = initialEditorState();
  const updatedAt = new Date(2026, 4, 20, 12, 34).getTime();
  const current = chartFixture('conflict', {
    updatedAt,
    updatedBy: { id: 'bea', name: 'Bea' },
  }).meta;
  const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(
    updatedAt,
  );
  const conflicted = run(state, {
    type: 'saveConflicted',
    current,
    location: { kind: 'server', host: 'studio.example.org' },
  });
  expect(conflicted).toEqual({
    ...state,
    saveStatus: 'conflict',
    saveFailureKind: null,
    notice: { tone: 'danger', source: 'conflict', message: `Bea changed this chart at ${time}.` },
  });
  const project = titled('Another chart');
  expect(run(conflicted, { type: 'chartOpened', project, revision: 1 })).toEqual(
    run(state, { type: 'chartOpened', project, revision: 1 }),
  );
});
