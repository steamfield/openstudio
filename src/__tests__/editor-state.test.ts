import { describe, expect, it } from 'vitest';
import { newProject, updateSpec } from '../core/project';
import { type EditorState, EMPTY_SELECTION, initialEditorState } from '../editor/state';
import { referencePatterns, revenueSpec } from '../patterns';
import { pinned, run, titled, withHistory } from './editor-state-fixtures';

describe('editor state: document, drafts and history', () => {
  it('starts on the revenue sample with the documented defaults', () => {
    const state = initialEditorState();
    expect(state.history).toEqual({ past: [], present: newProject(revenueSpec), future: [] });
    expect(state).toMatchObject({
      autosaveArmed: false,
      sample: 'line',
      saveStatus: 'idle',
      autosaveBlocked: false,
      recoveries: [],
      visualizeTab: 'refine',
      question: 'comparison',
      roles: {},
      width: 768,
      replay: 0,
      editing: false,
      previewYear: null,
      selection: EMPTY_SELECTION,
      diagnostics: [],
      renderError: null,
      dataView: 'source',
      exportFormat: 'svg',
      exporting: false,
      dialog: null,
      patch: null,
      notice: null,
    });
  });

  it('records an opened draft and shows or clears its message', () => {
    const recoveries = [{ key: 'openchart.studio.draft.v1.recovery.1', raw: '{' }];
    const opened = run(initialEditorState(), {
      type: 'draftOpened',
      recoveries,
      autosaveBlocked: true,
      message: 'The saved draft could not be opened.',
    });
    expect(opened.recoveries).toEqual(recoveries);
    expect(opened.autosaveBlocked).toBe(true);
    expect(opened.notice).toEqual({
      tone: 'info',
      message: 'The saved draft could not be opened.',
      source: 'draft',
    });
    const quiet = run(opened, {
      type: 'draftOpened',
      recoveries: [],
      autosaveBlocked: false,
      message: '',
    });
    expect(quiet.notice).toBeNull();
  });

  it('restores a draft as a fresh history without arming autosave', () => {
    const draft = titled('Restored');
    const state = run(withHistory(titled('A'), titled('B')), {
      type: 'draftRestored',
      project: draft,
    });
    expect(state.history).toEqual({ past: [], present: draft, future: [] });
    expect(state.saveStatus).toBe('saved');
    expect(state.sample).toBe('');
    expect(state.autosaveArmed).toBe(false);
  });

  it('commits a project as an undoable edit and clears the selection', () => {
    const start = { ...initialEditorState(), selection: pinned };
    const next = titled('Committed');
    const state = run(start, { type: 'projectCommitted', project: next });
    expect(state.history).toEqual({
      past: [{ project: start.history.present, label: 'Edit the chart' }],
      present: next,
      future: [],
    });
    expect(state.autosaveArmed).toBe(true);
    expect(state.selection).toEqual(EMPTY_SELECTION);
  });

  it('changes the spec within the present project and keeps the selection', () => {
    const start = { ...initialEditorState(), selection: pinned };
    const spec = { ...revenueSpec, chrome: { ...revenueSpec.chrome, title: 'Changed' } };
    const state = run(start, { type: 'specChanged', spec });
    expect(state.history.present).toEqual(updateSpec(start.history.present, spec));
    expect(state.history.past).toEqual([
      { project: start.history.present, label: 'Edit the chart' },
    ]);
    expect(state.autosaveArmed).toBe(true);
    expect(state.selection).toBe(pinned);
  });

  it('leaves history untouched by a commit equal to the present, and still arms', () => {
    const start = initialEditorState();
    const state = run(start, {
      type: 'projectCommitted',
      project: structuredClone(start.history.present),
    });
    expect(state.history).toBe(start.history);
    expect(state.autosaveArmed).toBe(true);
  });

  it('keeps at most 100 undo steps', () => {
    const commits = Array.from({ length: 105 }, (_, index) => ({
      type: 'projectCommitted' as const,
      project: titled(`Version ${index}`),
    }));
    expect(run(initialEditorState(), ...commits).history.past).toHaveLength(100);
  });

  it('undoes and redoes, arming autosave, and stops at either end', () => {
    const before = titled('Before');
    const after = titled('After');
    const undone = run(withHistory(before, after), { type: 'undone' });
    expect(undone.history).toEqual({
      past: [],
      present: before,
      future: [{ project: after, label: 'Edit the chart' }],
    });
    expect(undone.autosaveArmed).toBe(true);
    const redone = run({ ...undone, autosaveArmed: false }, { type: 'redone' });
    expect(redone.history).toEqual({
      past: [{ project: before, label: 'Edit the chart' }],
      present: after,
      future: [],
    });
    expect(redone.autosaveArmed).toBe(true);
    expect(run(undone, { type: 'undone' }).history).toBe(undone.history);
    expect(run(redone, { type: 'redone' }).history).toBe(redone.history);
  });

  it('resets the sample, roles, preview year and selection on import and closes the dialog', () => {
    const start: EditorState = {
      ...initialEditorState(),
      roles: { measure: 'revenue' },
      previewYear: '2021',
      selection: pinned,
      dialog: 'import',
      visualizeTab: 'layout',
    };
    for (const kind of ['new', 'replace', 'project'] as const) {
      const state = run(start, { type: 'imported', kind });
      expect(state).toMatchObject({ sample: '', roles: {}, previewYear: null, dialog: null });
      expect(state.selection).toEqual(EMPTY_SELECTION);
      expect(state.visualizeTab).toBe(kind === 'new' ? 'chart-type' : 'layout');
    }
  });

  it('chooses a sample and resets the preview year, roles and selection', () => {
    const id = referencePatterns[1].id;
    const start = {
      ...initialEditorState(),
      roles: { measure: 'x' },
      previewYear: '2021',
      selection: pinned,
    };
    const state = run(start, { type: 'sampleChosen', id });
    expect(state).toMatchObject({ sample: id, roles: {}, previewYear: null });
    expect(state.selection).toEqual(EMPTY_SELECTION);
  });
});
