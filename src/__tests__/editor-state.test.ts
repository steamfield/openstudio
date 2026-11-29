import { describe, expect, it } from 'vitest';
import { newProject, updateSpec } from '../core/project';
import { type EditorState, EMPTY_SELECTION, initialEditorState } from '../editor/state';
import { referencePatterns, revenueSpec } from '../patterns';
import { pinned, run, titled, withHistory } from './editor-state-fixtures';

describe('editor state: document and history', () => {
  it('starts on the revenue sample with the documented defaults', () => {
    const state = initialEditorState();
    expect(state.history).toEqual({ past: [], present: newProject(revenueSpec), future: [] });
    expect(state).toMatchObject({
      autosaveArmed: false,
      saveStatus: 'idle',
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

  it('opens a chart as a fresh history without arming autosave', () => {
    const project = titled('Opened');
    const start = { ...withHistory(titled('A'), titled('B')), autosaveArmed: true };
    const state = run(start, {
      type: 'chartOpened',
      project,
      revision: 7,
    });
    expect(state.history).toEqual({ past: [], present: project, future: [] });
    expect(state.saveStatus).toBe('saved');
    expect(state.autosaveArmed).toBe(false);
  });

  it('records an undo label and arms autosave after a source edit', () => {
    const start = initialEditorState();
    const next = newProject({ ...revenueSpec, data: revenueSpec.data.slice(1) });
    const state = run(start, { type: 'operationApplied', project: next, label: 'Edit the data' });
    expect(state.history).toEqual({
      past: [{ project: start.history.present, label: 'Edit the data' }],
      present: next,
      future: [],
    });
    expect(state.autosaveArmed).toBe(true);
  });

  it('applies a spec edit within the present project and keeps the selection', () => {
    const start = { ...initialEditorState(), selection: pinned };
    const spec = { ...revenueSpec, chrome: { ...revenueSpec.chrome, title: 'Changed' } };
    const project = updateSpec(start.history.present, spec);
    const state = run(start, { type: 'operationApplied', project, label: 'Rename to “Changed”' });
    expect(state.history.present).toEqual(project);
    expect(state.history.past).toEqual([
      { project: start.history.present, label: 'Rename to “Changed”' },
    ]);
    expect(state.autosaveArmed).toBe(true);
    expect(state.selection).toBe(pinned);
  });

  it('keeps at most 100 undo steps', () => {
    const edits = Array.from({ length: 105 }, (_, index) => ({
      type: 'operationApplied' as const,
      project: titled(`Version ${index}`),
      label: `Rename to “Version ${index}”`,
    }));
    expect(run(initialEditorState(), ...edits).history.past).toHaveLength(100);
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

  it('resets roles, preview year and selection on import and closes the dialog', () => {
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
      expect(state).toMatchObject({ roles: {}, previewYear: null, dialog: null });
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
    expect(state).toMatchObject({ roles: {}, previewYear: null });
    expect(state.selection).toEqual(EMPTY_SELECTION);
  });

  it('starts as owner with no unsaved edit time', () => {
    const state = initialEditorState();
    expect(state.access).toBe('owner');
    expect(state.unsavedSince).toBeNull();
  });

  it('flips chart access on lock loss and gain without changing the rest of the state', () => {
    const start = initialEditorState();
    const viewer = run(start, { type: 'chartLockLost' });
    expect(viewer).toEqual({ ...start, access: 'viewer' });
    const owner = run(viewer, { type: 'chartLockGained' });
    expect(owner).toEqual({ ...viewer, access: 'owner' });
  });
});
