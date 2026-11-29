import { describe, expect, it } from 'vitest';
import { newProject } from '../core/project';
import {
  type EditorAction,
  type EditorState,
  EMPTY_SELECTION,
  editorReducer,
  initialEditorState,
} from '../editor/state/state';
import { revenueSpec } from '../samples/patterns';
import {
  diagnostic,
  patch,
  pinned,
  run,
  titled,
  withHistory,
} from '../test/fixtures/editor-state-fixtures';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

describe('editor state: canvas, dialogs, saving and notices', () => {
  it('turns editing on by clearing the preview year and selection, and a year turns it off', () => {
    const start = { ...initialEditorState(), previewYear: '2021', selection: pinned };
    const editing = run(start, { type: 'editingSet', editing: true });
    expect(editing).toMatchObject({ editing: true, previewYear: null });
    expect(editing.selection).toEqual(EMPTY_SELECTION);
    const year = run(editing, { type: 'previewYearChanged', year: '2022' });
    expect(year).toMatchObject({ editing: false, previewYear: '2022' });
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
    const shown = run(initialEditorState(), { type: 'noticeShown', message: 'Ready.' });
    expect(shown.notice).toEqual({ tone: 'info', message: 'Ready.', source: 'command' });
    const danger = run(shown, { type: 'noticeShown', message: 'Failed.', tone: 'danger' });
    expect(danger.notice).toEqual({ tone: 'danger', message: 'Failed.', source: 'command' });
    expect(run(danger, { type: 'noticeDismissed' }).notice).toBeNull();
  });

  it('marks an export in progress and shows its outcome', () => {
    const started = run(initialEditorState(), { type: 'exportStarted' });
    expect(started.exporting).toBe(true);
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
        { type: 'noticeShown', message: 'Not saved.' },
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
    ['replay', { type: 'replayed' }, 1],
    ['dataView', { type: 'dataViewChanged', view: 'prepared' }, 'prepared'],
    ['exportFormat', { type: 'exportFormatChanged', format: 'png' }, 'png'],
    ['question', { type: 'questionChanged', question: 'change' }, 'change'],
    ['roles', { type: 'rolesChanged', roles: { time: 'year' } }, { time: 'year' }],
    ['selection', { type: 'selectionChanged', selection: pinned }, pinned],
    ['diagnostics', { type: 'diagnosticsChanged', diagnostics: [diagnostic] }, [diagnostic]],
    ['renderError', { type: 'renderFailed', message: 'Cannot draw.' }, 'Cannot draw.'],
  ])('%s changes alone', (field, action, value) => {
    const start = initialEditorState();
    expect(run(start, action)).toEqual({ ...start, [field]: value });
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
      { type: 'imported', kind: 'new' },
      { type: 'sampleChosen', id: 'map' },
      { type: 'questionChanged', question: 'change' },
      { type: 'rolesChanged', roles: { time: 'year' } },
      { type: 'widthChanged', width: 320 },
      { type: 'replayed' },
      { type: 'editingSet', editing: true },
      { type: 'previewYearChanged', year: '2021' },
      { type: 'selectionChanged', selection: pinned },
      { type: 'diagnosticsChanged', diagnostics: [diagnostic] },
      { type: 'renderFailed', message: 'Cannot draw.' },
      { type: 'renderRecovered' },
      { type: 'dataViewChanged', view: 'prepared' },
      { type: 'exportFormatChanged', format: 'csv' },
      { type: 'exportStarted' },
      { type: 'exportEnded', message: 'Done.' },
      { type: 'dialogOpened', dialog: 'json' },
      { type: 'fixPreviewed', patch },
      { type: 'dialogClosed' },
      { type: 'noticeShown', message: 'Note.' },
      { type: 'noticeDismissed' },
      { type: 'saveScheduled' },
      { type: 'saveSucceeded' },
      { type: 'saveFailed', kind: 'failed', message: 'Failed.' },
      { type: 'routeChanged', route: { name: 'visualize', tab: 'layout' } },
    ];
    const start = {
      ...withHistory(titled('Before'), titled('After')),
      selection: pinned,
      renderError: 'Cannot draw.',
    };
    const snapshot = structuredClone(start);
    deepFreeze(start);
    for (const action of actions) expect(() => editorReducer(start, action)).not.toThrow();
    expect(start).toEqual(snapshot);
  });
});
