/** Editor commands for chart changes, library actions and downloads. */

import type { DataRow, VizSpec } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import type { Dispatch, RefObject } from 'react';
import { chartTitle } from '../charts/chart-record';
import { deleteChart } from '../charts/library-actions';
import type { OperationCall } from '../core/operations/types';
import { prepareProject, type StudioProject, serializeProject } from '../core/project';
import type { RecipeStep } from '../core/recipe/types';
import { isSupported, type PreviewHandle } from '../Preview';
import type { ChartStore } from '../store/types';
import { exportAs, saveFile } from './downloads';
import { messageOf } from './errors';
import { applyJson, type DocumentEdits, importDocument } from './importing';
import type { EditorRoute } from './routes';
import { runOperation, runOperations } from './run-operation';
import { chooseSample, duplicateOpenChart, startEditorChart } from './start-chart';
import type { EditorAction, EditorState } from './state';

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
  /** Storage and session controls, when the commands have a chart route. */
  chart?: {
    store: ChartStore;
    id: string;
    route: EditorRoute;
    isOpen: boolean;
    currentHash(): string;
    openHash(hash: string, showChartType: boolean): void;
    openLibrary(notice: { message: string; undoChartId?: string }): void;
    reload(): Promise<void>;
    save(overwrite?: boolean): Promise<boolean>;
    flush(): Promise<boolean>;
  };
}

/** The commands the steps, dialogs and top bar call. */
export interface EditorCommands {
  /** Applies the operation `call` to the document; false, with a notice saying why, when it is refused. */
  apply(call: OperationCall): boolean;
  /** Applies `calls` as one undo step, labeled `label` or the first call's label; false, with a notice saying why, when any call is refused. */
  applyAll(calls: OperationCall[], label?: string): boolean;
  /**
   * Applies the operation `call` for a dialog.
   * @throws When the operation is refused, with the message the dialog shows.
   */
  applyInDialog(call: OperationCall): void;
  /** Validates `next` and makes it the present; false, with a notice saying why, when it is refused. */
  commit(next: StudioProject): boolean;
  /** Validates `next` and keeps the source and preparation; false, with a notice saying why, when refused. */
  change(next: VizSpec): boolean;
  /** Steps back one edit. */
  undo(): void;
  /** Steps forward one edit. */
  redo(): void;
  /**
   * Replaces the source rows and field metadata, and prepares them again.
   * @throws When the current preparation no longer fits the edited rows.
   */
  editSource(source: DataRow[], sourceFields: StudioProject['sourceFields']): void;
  /** Applies the recipe to the source rows; a failure shows a notice instead. */
  prepare(recipe: RecipeStep[]): void;
  /**
   * Starts a new document from the sample `id` and opens Visualize on its last
   * tab. A failed creation shows its notice.
   * @throws When no sample has that id.
   */
  chooseSample(id: string): Promise<boolean>;
  /**
   * Imports a project, a spec or delimited text and opens Data on success.
   * Resolves false after showing a danger notice when a new chart cannot be saved.
   * @throws When `text` cannot be parsed or its document is refused; the import
   *   dialog shows the message and nothing changes.
   */
  importDocument(text: string, options: ImportOptions): boolean | Promise<boolean>;
  /**
   * Applies an edited JSON spec, or opens a new chart when the spec supplies new rows.
   * @throws When the JSON is invalid, unsupported, too large, would change
   *   prepared rows, or its document is refused; the dialog stays open.
   */
  applyJson(text: string): undefined | Promise<boolean>;
  /** Sets the visualization's title, keeping the object form when the title has one. */
  rename(title: string): void;
  /** Duplicates the current chart and opens the copy. */
  duplicateChart(): Promise<void>;
  /** Deletes the current chart and returns to the library. */
  deleteChart(): Promise<void>;
  /** Retries saving the current chart. */
  retrySave(): Promise<void>;
  /** Loads the newer version or keeps this tab's version. */
  resolveConflict(choice: 'reload' | 'keep'): Promise<void>;
  /** Exports the chart in the current format and shows a notice when it is ready or fails. */
  exportAs(): Promise<void>;
  /** Downloads the document as `openchart.studio.json`; a failure shows a danger notice instead. */
  downloadProject(): void;
  /** Downloads `contents` as a file called `name`, as JSON unless `type` says otherwise. */
  saveFile(contents: string, name: string, type?: string): void;
}

const UNSUPPORTED_TYPE_MESSAGE =
  'Studio supports charts, maps, and tables. Use the library for other visualization types.';

/** Shows `message` in the notice row. */
function showNotice(deps: CommandDeps, message: string, tone?: 'danger'): void {
  deps.dispatch(tone ? { type: 'noticeShown', message, tone } : { type: 'noticeShown', message });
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

/** Why `next` cannot become the present, or '' when it serializes and validates. */
function projectRefusal(next: StudioProject): string {
  try {
    serializeProject(next);
  } catch (error) {
    return messageOf(error);
  }
  return validationMessage(next.spec);
}

/** Makes `next` the present and returns true, or reports why not and returns false. */
function commitProject(deps: CommandDeps, next: StudioProject): boolean {
  const refusal = projectRefusal(next);
  if (refusal) {
    showNotice(deps, refusal);
    return false;
  }
  deps.dispatch({ type: 'projectCommitted', project: next });
  return true;
}

/** Puts `next` in the present project and returns true, or reports why not and returns false. */
function changeSpec(deps: CommandDeps, next: VizSpec): boolean {
  if (!isSupported(next)) {
    showNotice(deps, UNSUPPORTED_TYPE_MESSAGE);
    return false;
  }
  const invalid = validationMessage(next);
  if (invalid) {
    showNotice(deps, invalid);
    return false;
  }
  deps.dispatch({ type: 'specChanged', spec: next });
  return true;
}

async function deleteOpenChart(deps: CommandDeps): Promise<void> {
  const { chart } = deps;
  if (!chart?.isOpen) return;
  const from = chart.currentHash();
  const saved = await chart.flush();
  const deleted = `Deleted ${chartTitle(present(deps).spec)}.`;
  try {
    await deleteChart(chart.store, chart.id, Date.now());
  } catch (error) {
    console.error('Could not delete the chart.', error);
    showNotice(deps, `Could not delete this chart. ${messageOf(error)}`, 'danger');
    return;
  }
  if (chart.currentHash() === from) {
    const message = saved
      ? deleted
      : `${deleted} Your latest edits were not saved. Undo restores the last saved version.`;
    chart.openLibrary({ message, undoChartId: chart.id });
  }
}

/** Downloads the present project, or explains in a danger notice why it cannot. */
function downloadProject(deps: CommandDeps): void {
  try {
    saveFile(serializeProject(present(deps)), 'openchart.studio.json');
  } catch (error) {
    deps.dispatch({ type: 'noticeShown', message: messageOf(error), tone: 'danger' });
  }
}

function dialogCommands(deps: CommandDeps) {
  const applyInDialog = (call: OperationCall) => {
    runOperation(deps, call, (message) => {
      throw new Error(message);
    });
  };
  const startImport = (project: StudioProject, delimited = false) => {
    const refusal = projectRefusal(project);
    if (refusal) throw new Error(refusal);
    return startEditorChart(deps, project, { name: 'data' }, delimited);
  };
  const dialogEdits: DocumentEdits = {
    commit: startImport,
    change(next) {
      applyInDialog({ name: 'document.replaceSpec', input: { spec: next } });
    },
  };
  return {
    applyInDialog,
    importDocument: (text: string, options: ImportOptions) =>
      importDocument(deps, text, options, applyInDialog, startImport),
    applyJson: (text: string) => applyJson(deps, dialogEdits, text),
  };
}

/** The command set over `deps`. */
export function createCommands(deps: CommandDeps): EditorCommands {
  const commit = (next: StudioProject) => commitProject(deps, next);
  return {
    ...dialogCommands(deps),
    apply: (call) => runOperation(deps, call, (message) => showNotice(deps, message)),
    applyAll: (calls, label) =>
      runOperations(deps, calls, (message) => showNotice(deps, message), label),
    commit,
    change: (next) => changeSpec(deps, next),
    undo: () => deps.dispatch({ type: 'undone' }),
    redo: () => deps.dispatch({ type: 'redone' }),
    editSource(source, sourceFields) {
      const project = present(deps);
      commit(prepareProject({ ...project, source, sourceFields }, project.recipe));
    },
    prepare(recipe) {
      try {
        commit(prepareProject(present(deps), recipe));
      } catch (error) {
        showNotice(deps, messageOf(error));
      }
    },
    chooseSample: (id) => chooseSample(deps, id),
    rename(title) {
      runOperation(deps, { name: 'document.rename', input: { title } }, (message) =>
        showNotice(deps, message),
      );
    },
    duplicateChart: () => duplicateOpenChart(deps),
    deleteChart: () => deleteOpenChart(deps),
    async retrySave() {
      await deps.chart?.save();
    },
    async resolveConflict(choice) {
      if (choice === 'reload') await deps.chart?.reload();
      else await deps.chart?.save(true);
    },
    exportAs: () => exportAs(deps),
    downloadProject: () => downloadProject(deps),
    saveFile,
  };
}
