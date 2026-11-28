import { clarity, type DataRow, type VizSpec } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import type { Dispatch, RefObject } from 'react';
import { checkImportSize, type ImportedData, importDelimited, MAX_IMPORT_ROWS } from '../document';
import type { createDraftSession } from '../drafts';
import { isSupported, type PreviewHandle } from '../Preview';
import { referencePatterns } from '../patterns';
import {
  newProject,
  parseProject,
  prepareProject,
  replaceSource,
  type StudioProject,
  serializeProject,
  validateProjectSpec,
} from '../project';
import type { EditorRoute } from './routes';
import { selectExportFormat, selectSpec } from './selectors';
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
  /**
   * Downloads the document as `openchart.studio.json`.
   * @throws When the project exceeds 20 MB.
   */
  downloadProject(): void;
  /** Downloads the recovery draft stored under `key`; an unknown key downloads nothing. */
  downloadRecovery(key: string): void;
  /** Downloads `contents` as a file called `name`, as JSON unless `type` says otherwise. */
  saveFile(contents: string, name: string, type?: string): void;
}

const OBJECT_URL_LIFETIME_MS = 1000;
const UNSUPPORTED_TYPE_MESSAGE =
  'This reference workbench supports charts, maps, and tables. Use the library for other visualization types.';
// The arrow is escaped because the design rules reserve literal arrows for icons;
// the message text is the old editor's, unchanged.
const PREPARED_ROWS_MESSAGE =
  'This JSON changes prepared rows. Use Import data \u2192 Start a new document to replace the source. Appearance-only edits preserve your source and preparation.';
const NO_DRAFT_MESSAGE = 'No saved draft yet. Your first edit creates one.';

/** The text a caught failure shows. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Shows `message` in the notice row. */
function showNotice(deps: CommandDeps, message: string): void {
  deps.dispatch({ type: 'noticeShown', message });
}

/** The document as it is when the command runs. */
function present(deps: CommandDeps): StudioProject {
  return deps.getState().history.present;
}

/** Starts a browser download of `blob` as `name`. */
function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
}

/** Downloads `contents` as `name`. */
function saveFile(contents: string, name: string, type = 'application/json'): void {
  downloadBlob(new Blob([contents], { type }), name);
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

/** A new table document that shows every imported column. */
function tableProject(imported: ImportedData): StudioProject {
  const fieldTypes = Object.entries(imported.fields).map(([key, type]) => [key, { type }]);
  return newProject({
    type: 'table',
    theme: clarity,
    watermark: false,
    mobileLayout: 'priority',
    rowKey: imported.key,
    fields: {
      ...Object.fromEntries(fieldTypes),
      [imported.key]: { type: 'text', role: 'identity' },
    },
    data: imported.rows,
    columns: Object.keys(imported.fields).map((key) => ({ key, label: key, sortable: true })),
    pagination: { pageSize: 10 },
    chrome: {
      title: 'What does your data show?',
      subtitle: 'Choose a question to explore a composition.',
    },
  });
}

/**
 * The document `text` produces: a parsed project or spec, a new table, or the
 * present design with its rows replaced.
 * @throws When the text cannot be parsed or a replaced field has no matching column.
 */
function importedProject(
  text: string,
  options: ImportOptions,
  current: StudioProject,
): StudioProject {
  if (text.trimStart().startsWith('{')) return parseProject(text);
  const imported = importDelimited(text);
  if (options.mode === 'replace') return replaceSource(current, imported, options.mapping);
  return tableProject(imported);
}

/** Commits the imported document, resets what belonged to the old one, and opens Data. */
function importDocument(deps: CommandDeps, text: string, options: ImportOptions): void {
  const kind = text.trimStart().startsWith('{') ? 'project' : options.mode;
  commitProject(deps, importedProject(text, options, present(deps)));
  deps.dispatch({ type: 'imported', kind });
  deps.navigate({ name: 'data' });
}

/**
 * The spec an edited JSON document holds, checked against the workbench's limits.
 * @throws When the JSON is too large, invalid, unsupported, or has too many rows.
 */
function parseJsonSpec(text: string) {
  checkImportSize(text);
  const result = validateProjectSpec(JSON.parse(text));
  if (!result.valid || !result.normalized)
    throw new Error(result.errors.map((error) => error.message).join('\n'));
  if (!isSupported(result.normalized))
    throw new Error('This workbench supports charts, maps, and tables.');
  if (result.normalized.data.length > MAX_IMPORT_ROWS)
    throw new Error('This workbench accepts up to 20,000 rows.');
  return result.normalized;
}

/** Applies an edited spec: an appearance edit keeps the source, new rows start a new document. */
function applyJson(deps: CommandDeps, text: string): void {
  const spec = parseJsonSpec(text);
  const project = present(deps);
  const { preparation } = project;
  if (JSON.stringify(spec.data) === JSON.stringify(project.spec.data)) changeSpec(deps, spec);
  else if (preparation.summary || preparation.filter) throw new Error(PREPARED_ROWS_MESSAGE);
  else commitProject(deps, newProject(spec));
  deps.dispatch({ type: 'dialogClosed' });
}

/** Starts a new document from a sample and opens Visualize on the tab it was last on. */
function chooseSample(deps: CommandDeps, id: string): void {
  const sample = referencePatterns.find((pattern) => pattern.id === id);
  if (!sample) throw new Error(`There is no sample called "${id}".`);
  commitProject(deps, newProject(structuredClone(sample.spec)));
  deps.dispatch({ type: 'sampleChosen', id });
  deps.navigate({ name: 'visualize', tab: deps.getState().visualizeTab });
}

/** Sets the title text, in the object form when the title already uses it. */
function rename(deps: CommandDeps, title: string): void {
  const spec = present(deps).spec;
  const current = spec.chrome?.title;
  const currentText = typeof current === 'string' ? current : (current?.text ?? '');
  if (title === currentText) return;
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

/** The export as a file: CSV of the document's full rows, or an image from the preview. */
async function exportedFile(deps: CommandDeps): Promise<{ blob: Blob; format: string }> {
  const state = deps.getState();
  const format = selectExportFormat(state);
  const exported =
    format === 'csv'
      ? exportCSV(selectSpec(state).data)
      : await deps.preview.current?.export(format);
  if (exported === undefined) throw new Error('Switch to preview before exporting.');
  if (typeof exported !== 'string') return { blob: exported, format };
  const type = format === 'svg' ? 'image/svg+xml' : 'text/csv;charset=utf-8';
  return { blob: new Blob([exported], { type }), format };
}

/** Downloads the export and reports its outcome in the notice row. */
async function exportAs(deps: CommandDeps): Promise<void> {
  deps.dispatch({ type: 'exportStarted' });
  try {
    const { blob, format } = await exportedFile(deps);
    downloadBlob(blob, `openchart.${format}`);
    deps.dispatch({
      type: 'exportEnded',
      message: `Your ${format.toUpperCase()} export is ready.`,
    });
  } catch (error) {
    deps.dispatch({ type: 'exportEnded', message: messageOf(error) });
  }
}

/** Downloads the recovery draft under `key`, if the editor knows one. */
function downloadRecovery(deps: CommandDeps, key: string): void {
  const draft = deps.getState().recoveries.find((item) => item.key === key);
  if (draft) saveFile(draft.raw, 'openchart-recovery.json');
}

/** The command set over `deps`. */
export function createCommands(deps: CommandDeps): EditorCommands {
  const commit = (next: StudioProject) => commitProject(deps, next);
  return {
    commit,
    change: (next) => changeSpec(deps, next),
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
    importDocument: (text, options) => importDocument(deps, text, options),
    applyJson: (text) => applyJson(deps, text),
    rename: (title) => rename(deps, title),
    reopenDraft: () => reopenDraft(deps),
    exportAs: () => exportAs(deps),
    downloadProject: () => saveFile(serializeProject(present(deps)), 'openchart.studio.json'),
    downloadRecovery: (key) => downloadRecovery(deps, key),
    saveFile,
  };
}
