/** Tests editor state for saving: stopped stores, signed-out and folder-conflict notices and outside members. */

import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, it } from 'vitest';
import { run, titled, withHistory } from '../../test/fixtures/editor-state-fixtures';
import { selectPrimaryAction } from './selectors';
import { type EditorAction, type EditorState, initialEditorState } from './state';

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
    conflictRevision: current.revision,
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
    conflictRevision: current.revision,
    saveFailureKind: null,
    notice: { tone: 'danger', source: 'conflict', message: `Bea changed this chart at ${time}.` },
  });
  const project = titled('Another chart');
  expect(run(conflicted, { type: 'chartOpened', project, revision: 1 })).toEqual(
    run(state, { type: 'chartOpened', project, revision: 1 }),
  );
});
