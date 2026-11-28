import type { DataRow, VizSpec } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import type { Dispatch, RefObject } from 'react';
import type { createDraftSession } from '../drafts';
import { isSupported, type PreviewHandle } from '../Preview';
import { referencePatterns } from '../patterns';
import { newProject, prepareProject, type StudioProject, serializeProject } from '../project';
import { exportAs, saveFile } from './downloads';
import { messageOf } from './errors';
import { applyJson, importDocument } from './importing';
import type { EditorRoute } from './routes';
import { selectTitle } from './selectors';
import type { EditorAction, EditorState } from './state';

/**
 * The editor's commands: every change to the document and every side effect
 * (storage, downloads, export, navigation) goes through one of these.
 */

/** How an import of delimited text treats the current document. */
export interface ImportOptions {
  /** 'new' starts a new document; 'replace' swaps the rows and keeps the design. */
  mode: 'new' | 'replace';
  /** For 'replace': each current field name to the imported column that replaces it. */
  mapping: Record<string, string>;
}

/** What the commands read and call. */
export interface CommandDeps {
  /** The latest state, read when a command runs rather than when it was created. */
  getState(): EditorState;
  /** Sends an action to the editor's reducer. */
  dispatch: Dispatch<EditorAction>;
  /** Moves the editor to `route`, pushing a history entry. */
  navigate(route: EditorRoute): void;
  /** The canvas preview, which renders image exports. */
  preview: RefObject<PreviewHandle | null>;
  /** The provider's one draft session. */
  drafts: ReturnType<typeof createDraftSession>;
}

/** The commands the steps, dialogs and top bar call. */
export interface EditorCommands {
  /** Validates `next` and makes it the present; a failure shows a notice instead. */
  commit(next: StudioProject): void;
  /** Validates `next` and keeps the source and preparation; a failure shows a notice instead. */
  change(next: VizSpec): void;
  /** Steps back one edit. */
  undo(): void;
  /** Steps forward one edit. */
  redo(): void;
  /**
   * Replaces the source rows and field metadata, and prepares them again.
   * @throws When the current preparation no longer fits the edited rows.
   */
  editSource(source: DataRow[], sourceFields: StudioProject['sourceFields']): void;
  /** Applies a filter or summary to the source rows; a failure shows a notice instead. */
  prepare(preparation: StudioProject['preparation']): void;
  /**
   * Starts a new document from the sample `id` and opens Visualize on its last tab.
   * @throws When no sample has that id.
   */
  chooseSample(id: string): void;
  /**
   * Imports a project, a spec or delimited text, closes the dialog and opens Data.
   * @throws When `text` cannot be parsed; the import dialog shows the message.
   */
  importDocument(text: string, options: ImportOptions): void;
  /**
   * Applies an edited JSON spec to the document and closes the dialog.
   * @throws When the JSON is invalid, unsupported, too large, or would change prepared rows.
   */
  applyJson(text: string): void;
  /** Sets the visualization's title, keeping the object form when the title has one. */
  rename(title: string): void;
  /** Reads the browser's draft again and commits it, or explains why there is none. */
  reopenDraft(): void;
  /** Exports the chart in the current format and shows a notice when it is ready or fails. */
  exportAs(): Promise<void>;
  /** Downloads the document as `openchart.studio.json`; a failure shows a danger notice instead. */
  downloadProject(): void;
  /** Downloads the recovery draft stored under `key`; an unknown key downloads nothing. */
  downloadRecovery(key: string): void;
  /** Downloads `contents` as a file called `name`, as JSON unless `type` says otherwise. */
  saveFile(contents: string, name: string, type?: string): void;
}

const UNSUPPORTED_TYPE_MESSAGE =
  'This reference workbench supports charts, maps, and tables. Use the library for other visualization types.';
const NO_DRAFT_MESSAGE = 'No saved draft yet. Your first edit creates one.';

/** Shows `message` in the notice row. */
function showNotice(deps: CommandDeps, message: string): void {
  deps.dispatch({ type: 'noticeShown', message });
}

/** The document as it is when the command runs. */
function present(deps: CommandDeps): StudioProject {
  return deps.getState().history.present;
}

/** The validation errors of `spec` as one message, or '' when it is valid. */
function validationMessage(spec: VizSpec): string {
  const validation = validateSpec(spec);
  return validation.valid ? '' : validation.errors.map((error) => error.message).join('\n');
}

/** Makes `next` the present when it serializes and validates; otherwise shows why not. */
function commitProject(deps: CommandDeps, next: StudioProject): void {
  try {
    serializeProject(next);
  } catch (error) {
    showNotice(deps, messageOf(error));
    return;
  }
  const invalid = validationMessage(next.spec);
  if (invalid) showNotice(deps, invalid);
  else deps.dispatch({ type: 'projectCommitted', project: next });
}

/** Puts `next` in the present project when it is supported and valid; otherwise shows why not. */
function changeSpec(deps: CommandDeps, next: VizSpec): void {
  if (!isSupported(next)) {
    showNotice(deps, UNSUPPORTED_TYPE_MESSAGE);
    return;
  }
  const invalid = validationMessage(next);
  if (invalid) showNotice(deps, invalid);
  else deps.dispatch({ type: 'specChanged', spec: next });
}

/** Starts a new document from a sample and opens Visualize on the tab it was last on. */
function chooseSample(deps: CommandDeps, id: string): void {
  const sample = referencePatterns.find((pattern) => pattern.id === id);
  if (!sample) throw new Error(`There is no sample called "${id}".`);
  commitProject(deps, newProject(structuredClone(sample.spec)));
  deps.dispatch({ type: 'sampleChosen', id });
  deps.navigate({ name: 'visualize', tab: deps.getState().visualizeTab });
}

/**
 * Sets the title text, in the object form when the title already uses it. The
 * displayed title, which the Name field starts from, counts as unchanged, and
 * so does an empty title on a spec that has none.
 */
function rename(deps: CommandDeps, title: string): void {
  const spec = present(deps).spec;
  const current = spec.chrome?.title;
  if (title === selectTitle(spec) || (title === '' && current === undefined)) return;
  const next = typeof current === 'object' ? { ...current, text: title } : title;
  changeSpec(deps, { ...spec, chrome: { ...spec.chrome, title: next } });
}

/** Reads the draft slot again and commits what it holds. */
function reopenDraft(deps: CommandDeps): void {
  try {
    const { project, recoveries, autosaveBlocked, message } = deps.drafts.open();
    deps.dispatch({ type: 'draftOpened', recoveries, autosaveBlocked, message });
    if (project) commitProject(deps, project);
    else if (!message) showNotice(deps, NO_DRAFT_MESSAGE);
  } catch (error) {
    showNotice(deps, messageOf(error));
  }
}

/** Downloads the recovery draft under `key`, if the editor knows one. */
function downloadRecovery(deps: CommandDeps, key: string): void {
  const draft = deps.getState().recoveries.find((item) => item.key === key);
  if (draft) saveFile(draft.raw, 'openchart-recovery.json');
}

/** Downloads the present project, or explains in a danger notice why it cannot. */
function downloadProject(deps: CommandDeps): void {
  try {
    saveFile(serializeProject(present(deps)), 'openchart.studio.json');
  } catch (error) {
    deps.dispatch({ type: 'noticeShown', message: messageOf(error), tone: 'danger' });
  }
}

/** The command set over `deps`. */
export function createCommands(deps: CommandDeps): EditorCommands {
  const commit = (next: StudioProject) => commitProject(deps, next);
  const change = (next: VizSpec) => changeSpec(deps, next);
  const edits = { commit, change };
  return {
    commit,
    change,
    undo: () => deps.dispatch({ type: 'undone' }),
    redo: () => deps.dispatch({ type: 'redone' }),
    editSource(source, sourceFields) {
      const project = present(deps);
      commit(prepareProject({ ...project, source, sourceFields }, project.preparation));
    },
    prepare(preparation) {
      try {
        commit(prepareProject(present(deps), preparation));
      } catch (error) {
        showNotice(deps, messageOf(error));
      }
    },
    chooseSample: (id) => chooseSample(deps, id),
    importDocument: (text, options) => importDocument(deps, edits, text, options),
    applyJson: (text) => applyJson(deps, edits, text),
    rename: (title) => rename(deps, title),
    reopenDraft: () => reopenDraft(deps),
    exportAs: () => exportAs(deps),
    downloadProject: () => downloadProject(deps),
    downloadRecovery: (key) => downloadRecovery(deps, key),
    saveFile,
  };
}
