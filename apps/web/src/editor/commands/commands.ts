/** Editor commands for chart changes, library actions and downloads. */

import { validateSpec } from '@opendata-ai/openchart-engine';
import type { ImportedData } from '@openstudio/core/document';
import { EmbedRefusedError, embedDocument } from '@openstudio/core/embed-document';
import { ImportRefusedError, ProjectFormatError, type Result } from '@openstudio/core/errors';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { OperationResult } from '@openstudio/core/operations/types';
import { type StudioProject, serializeProject } from '@openstudio/core/project';
import type { Dispatch } from 'react';
import type { EditorRoute } from '../../app/routes';
import { chartTitle } from '../../charts/chart-record';
import { deleteChart } from '../../charts/library-actions';
import { libraryFailureDetail } from '../../charts/library-failure';
import type { ChartStore } from '../../store/types';
import type { EditorAction, EditorState } from '../state/state';
import { downloadData, exportImage, saveFile } from './downloads';
import { downloadEmbed } from './embed-download';
import { applyJson, type DocumentEdits, importDocument, importTable } from './importing';
import {
  applyOperationResult,
  applyWithNotice,
  runOperation,
  runOperations,
} from './run-operation';
import {
  chooseSample,
  duplicateOpenChart,
  type StartResult,
  startEditorChart,
} from './start-chart';
import { type ChartExportSession, openTestEmbed, TestEmbedBlockedError } from './test-embed';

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
  /** Owns downloads and local-preview URLs until this chart closes. */
  chartExports: ChartExportSession;
  /** Storage and session controls, when the commands have a chart route. */
  chart?: {
    store: ChartStore;
    id: string;
    route: EditorRoute;
    isOpen: boolean;
    currentHash(): string;
    openHash(hash: string, options: { showChartType: boolean; firstSuggestion: boolean }): void;
    openLibrary(notice: { message: string; undoChartId?: string }): void;
    reload(): Promise<void>;
    save(overwrite?: boolean): Promise<boolean>;
    flush(): Promise<boolean>;
  };
}

/** The commands the steps, dialogs and top bar call. */
export interface EditorCommands {
  /** Applies one live edit without showing notices or refusals. @throws Never. */
  applyLive(call: TypedOperationCall, group: string): boolean;
  /** Closes the current edit group without changing the project. @throws Never. */
  closeEditGroup(): void;
  /** Applies the operation `call` to the document; false, with a notice saying why, when it is refused. */
  apply(call: TypedOperationCall): boolean;
  /**
   * Applies `calls` as one undo step, labeled `label` or the first call's label.
   * Returns false on refusal, reporting its sentence to `onRefused` or the notice row.
   * @throws {Error} When the supplied refusal callback throws.
   */
  applyAll(
    calls: TypedOperationCall[],
    label?: string,
    onRefused?: (message: string) => void,
  ): boolean;
  /** Applies the operation `call` for a dialog or field, which shows a refusal's message itself. */
  applyInDialog(call: TypedOperationCall): OperationResult;
  /** Steps back one edit. */
  undo(): void;
  /** Steps forward one edit. */
  redo(): void;
  /**
   * Starts a new document from the sample `id` and opens Visualize on its last
   * tab, resolving with the reason when it cannot. A failed creation shows its notice.
   * @throws When no sample has that id.
   */
  chooseSample(id: string): Promise<StartResult>;
  /**
   * Imports a project, a spec or delimited text and opens Data. Resolves with the
   * reason when the text or its document is refused or the new chart cannot be
   * started; the import dialog shows it and nothing changes.
   * @throws When an unexpected failure occurs; the dialog reports it.
   */
  importDocument(text: string, options: ImportOptions): Promise<Result>;
  /**
   * Imports a table that is already read, such as a workbook sheet through `tableFromCells`: a
   * new chart, or a replace that keeps the design, then opens Data. Resolves with the reason
   * when the replace is refused or the new chart cannot be started; the dialog shows it and
   * nothing changes.
   * @throws When an unexpected failure occurs; the dialog reports it.
   */
  importTable(imported: ImportedData, options: ImportOptions): Promise<Result>;
  /**
   * Applies an edited JSON spec, or opens a new chart when the spec supplies new
   * rows. Resolves with the reason when the JSON is invalid, unsupported, too
   * large, would change prepared rows, or the new chart cannot be started; the
   * dialog stays open and shows it.
   * @throws When an unexpected failure occurs; the dialog reports it.
   */
  applyJson(text: string): Promise<Result>;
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
  /** Downloads a sized image of the preview and reports success or failure. */
  exportImage(): Promise<void>;
  /** Downloads the shipped rows as CSV and reports success or failure. */
  downloadData(): void;
  /** Downloads the embed; returns an expected refusal for the inline message. */
  downloadEmbed(): Promise<string | undefined>;
  /** Opens a local embed; returns a refusal or blocked-tab sentence for the inline message. */
  openTestEmbed(): Promise<string | undefined>;
  /** Downloads the document as `openchart.studio.json`; a failure shows a danger notice instead. */
  downloadProject(): void;
  /** Downloads `contents` as a file called `name`, as JSON unless `type` says otherwise. */
  saveFile(contents: string, name: string, type?: string): void;
}

const DOWNLOAD_FAILED_MESSAGE =
  'The project could not be downloaded. Reload the page and try again.';

/** Shows `message` in the notice row. */
function showNotice(deps: CommandDeps, message: string, tone?: 'danger'): void {
  deps.dispatch(tone ? { type: 'noticeShown', message, tone } : { type: 'noticeShown', message });
}

/** The document as it is when the command runs. */
function present(deps: CommandDeps): StudioProject {
  return deps.getState().history.present;
}

/**
 * Validates a new project before creating it so the dialog can show a refusal.
 * @throws {ImportRefusedError} When the project exceeds the size limit.
 * @throws {ProjectFormatError} When its spec is invalid.
 * @throws {TypeError} When the project cannot be serialized.
 */
function validateNewDocument(project: StudioProject): void {
  serializeProject(project);
  const validation = validateSpec(project.spec);
  if (!validation.valid)
    throw new ProjectFormatError(validation.errors.map((error) => error.message).join('\n'));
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
    showNotice(deps, `Could not delete this chart. ${libraryFailureDetail(error)}`, 'danger');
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
    const refused = error instanceof ProjectFormatError || error instanceof ImportRefusedError;
    if (!refused) console.error('Project download failed.', error);
    deps.dispatch({
      type: 'noticeShown',
      message: refused ? error.message : DOWNLOAD_FAILED_MESSAGE,
      tone: 'danger',
    });
  }
}

function dialogCommands(deps: CommandDeps) {
  const applyInDialog = (call: TypedOperationCall) => applyOperationResult(deps, call);
  const dialogEdits: DocumentEdits = {
    applyInDialog,
    startNew(project, delimited = false) {
      validateNewDocument(project);
      return startEditorChart(deps, project, { name: 'data' }, delimited);
    },
  };
  return {
    applyInDialog,
    importDocument: (text: string, options: ImportOptions) =>
      importDocument(deps, text, options, dialogEdits),
    importTable: (imported: ImportedData, options: ImportOptions) =>
      importTable(deps, imported, options, dialogEdits),
    applyJson: (text: string) => applyJson(deps, dialogEdits, text),
  };
}

/** The command set over `deps`. */
export function createCommands(deps: CommandDeps): EditorCommands {
  async function reportEmbed(
    work: () => Promise<void>,
    message: string,
  ): Promise<string | undefined> {
    if (deps.getState().exporting) return;
    const signal = deps.chartExports.signal;
    deps.dispatch({ type: 'exportStarted' });
    try {
      await work();
      signal.throwIfAborted();
      deps.dispatch({ type: 'exportEnded', message });
    } catch (error) {
      if (signal.aborted) {
        deps.dispatch({ type: 'exportStopped' });
        return;
      }
      if (error instanceof EmbedRefusedError || error instanceof TestEmbedBlockedError) {
        deps.dispatch({ type: 'exportStopped' });
        return error.message;
      }
      console.error('Embed export failed.', error);
      deps.dispatch({
        type: 'exportFailed',
        message: 'The embed could not be made. Reload the page and try again.',
      });
    }
  }
  function downloadCurrentEmbed(): Promise<string | undefined> {
    const { history, width } = deps.getState();
    return reportEmbed(() => {
      const chart = embedDocument(history.present, { runtime: '', width });
      return downloadEmbed(history.present, width, deps.chartExports.signal, chart);
    }, 'Your embed is ready.');
  }
  function testCurrentEmbed(): Promise<string | undefined> {
    const { history, width } = deps.getState();
    return reportEmbed(() => {
      const chart = embedDocument(history.present, { runtime: '', width });
      return openTestEmbed(history.present, width, deps.chartExports, chart);
    }, 'Your local embed is ready.');
  }
  return {
    ...dialogCommands(deps),
    applyLive: (call, group) => applyOperationResult(deps, call, group).ok,
    closeEditGroup: () => deps.dispatch({ type: 'editGroupClosed' }),
    apply: (call) => applyWithNotice(deps, call),
    applyAll: (calls, label, onRefused) =>
      runOperations(deps, calls, onRefused ?? ((message) => showNotice(deps, message)), label),
    undo: () => deps.dispatch({ type: 'undone' }),
    redo: () => deps.dispatch({ type: 'redone' }),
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
    exportImage: () => exportImage(deps),
    downloadData: () => downloadData(deps),
    downloadEmbed: downloadCurrentEmbed,
    openTestEmbed: testCurrentEmbed,
    downloadProject: () => downloadProject(deps),
    saveFile,
  };
}
