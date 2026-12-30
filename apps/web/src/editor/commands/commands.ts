/** Editor commands for chart changes, library actions and downloads. */

import { validateSpec } from '@opendata-ai/openchart-engine';
import type { ApplyOutcome } from '@openstudio/assistant/loop';
import type { ImportedData } from '@openstudio/core/document';
import { ImportRefusedError, ProjectFormatError, type Result } from '@openstudio/core/errors';
import type { ImageOptions } from '@openstudio/core/export-options';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { OperationCall, OperationResult } from '@openstudio/core/operations/types';
import { type StudioProject, serializeProject } from '@openstudio/core/project';
import type { ReplacementInput } from '@openstudio/core/replacement-review';
import { chartTitle } from '@openstudio/library/chart-record';
import type { StoreLocation } from '@openstudio/library/location';
import type { ThemeStore } from '@openstudio/library/theme-types';
import type { ChartStore } from '@openstudio/library/types';
import type { Dispatch } from 'react';
import type { AppNotice } from '../../app/notices';
import type { EditorRoute } from '../../app/routes';
import { deleteChart } from '../../charts/library-actions';
import { libraryFailureDetail } from '../../charts/library-failure';
import { projectFileName } from '../../charts/project-filename';
import type { EditorAction, EditorState, SocialLossChange } from '../state/state';
import {
  downloadCurrentEmbed,
  downloadData,
  type ExportFailure,
  exportImage,
  saveFile,
  testCurrentEmbed,
} from './downloads';
import { applyJson, type DocumentEdits, importDocument, importTable } from './importing';
import { downloadPrepared, type PreparedFormat } from './prepared-download';
import {
  type AssistantReply,
  applyAssistantCall,
  applyOperationResult,
  applySocialLossConfirmed,
  applyWithNotice,
  clearsAfterEdit,
  operationFailureNotice,
  reportOperationFailure,
  runOperation,
  runOperations,
  splitNoticeMessage,
} from './run-operation';
import {
  chooseSample,
  duplicateOpenChart,
  type StartResult,
  startEditorChart,
} from './start-chart';
import type { ChartExportSession } from './test-embed';

/** How an import of delimited text treats the current document. */
export interface ImportOptions extends Omit<ReplacementInput, 'imported'> {
  /** 'new' starts a new document; 'replace' swaps the rows and keeps the design. */
  mode: 'new' | 'replace';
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
    themes: ThemeStore;
    location: StoreLocation;
    id: string;
    route: EditorRoute;
    isOpen: boolean;
    currentHash(): string;
    openHash(hash: string, options: { showChartType: boolean; firstSuggestion: boolean }): void;
    openLibrary(notice: AppNotice): void;
    reload(): Promise<void>;
    save(overwrite?: boolean): Promise<boolean>;
    flush(): Promise<boolean>;
    downloaded?(project: StudioProject): void;
  };
}

/** The commands the steps, dialogs and top bar call. */
export interface EditorCommands {
  /** Applies one live edit without showing notices or refusals. @throws Never. */
  applyLive(call: TypedOperationCall, group: string): boolean;
  /**
   * Closes the current edit group without changing the project.
   * When `group` is given, closes only a matching open group.
   * @throws Never.
   */
  closeEditGroup(group?: string): void;
  /** Applies one assistant tool call under the reply's edit group. @throws Never. */
  applyAssistantCall(call: OperationCall, reply: AssistantReply): ApplyOutcome;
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
  /**
   * Runs the change the notice refused for losing size adjustments, after their resets, as one
   * undo step. False, with the new refusal in the notice row, when it is refused again or the
   * chart changed since. @throws Never.
   */
  confirmSocialLoss(): boolean;
  /**
   * Runs a change whose size-adjustment losses the author confirmed in a dialog of its own: the
   * resets, then the change, as one undo step. Refused, with nothing changed, when the chart
   * changed since the losses were checked. Shows nothing; the dialog's owner reports a refusal.
   * @throws Never.
   */
  applySocialLossConfirmed(change: SocialLossChange): OperationResult;
  /** Applies the operation `call` for a dialog or field, which shows a refusal's message itself. */
  applyInDialog(call: TypedOperationCall, acknowledgedNotice?: string): OperationResult;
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
  exportImage(options?: ImageOptions, previewWidth?: number): Promise<ExportFailure | undefined>;
  /** Downloads the shipped rows as CSV and reports success or failure. */
  downloadData(): ExportFailure | undefined;
  /** Downloads Data's prepared rows; a stale snapshot is refused in the notice row. */
  downloadPrepared(format: PreparedFormat): void;
  /** Downloads the embed; returns a failure for the inline message. */
  downloadEmbed(): Promise<ExportFailure | undefined>;
  /** Opens a local embed; returns a failure for the inline message. */
  openTestEmbed(): Promise<ExportFailure | undefined>;
  /** Downloads the document as a `.studio.json` file named for its title; a failure shows a danger notice instead. */
  downloadProject(): void;
  /** Downloads `contents` as a file called `name`, as JSON unless `type` says otherwise. */
  saveFile(contents: string, name: string, type?: string): void;
}

const DOWNLOAD_FAILED_MESSAGE =
  "The project file couldn't be made. Keep this tab open, your edits are still here.";

/** Shows an operation failure with its severity and recovery actions. */
function showNotice(deps: CommandDeps, result: Extract<OperationResult, { ok: false }>): void {
  deps.dispatch({
    type: 'noticeShown',
    ...operationFailureNotice(result),
    ...(clearsAfterEdit(deps, result) && { refusal: true }),
  });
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
function validateNewDocument(project: StudioProject): StudioProject {
  serializeProject(project);
  const validation = validateSpec(project.spec);
  if (!validation.valid)
    throw new ProjectFormatError(validation.errors.map((error) => error.message).join('\n'));
  return project;
}

async function deleteOpenChart(deps: CommandDeps): Promise<void> {
  const { chart } = deps;
  if (!chart?.isOpen) return;
  const from = chart.currentHash();
  const saved = await chart.flush();
  const deleted = `Deleted ${chartTitle(present(deps).spec)}.`;
  try {
    await deleteChart(chart.store, chart.id, Date.now(), chart.location);
  } catch (error) {
    console.error('Could not delete the chart.', error);
    deps.dispatch({
      type: 'noticeShown',
      ...splitNoticeMessage(
        `Could not delete this chart. ${libraryFailureDetail(error, chart.location)}`,
      ),
      tone: 'danger',
    });
    return;
  }
  if (chart.currentHash() === from) {
    const message = saved
      ? deleted
      : `${deleted} Your latest edits were not saved. Undo restores the last saved version.`;
    chart.openLibrary({ message, undoChartId: chart.id, deletedUnsaved: !saved });
  }
}

/** Downloads the present project, or explains in a danger notice why it cannot. */
function downloadProject(deps: CommandDeps): void {
  try {
    const project = present(deps);
    saveFile(serializeProject(project), projectFileName(chartTitle(project.spec)));
    deps.chart?.downloaded?.(project);
  } catch (error) {
    const refused = error instanceof ProjectFormatError || error instanceof ImportRefusedError;
    if (!refused) console.error('Project download failed.', error);
    deps.dispatch({
      type: 'noticeShown',
      ...splitNoticeMessage(refused ? error.message : DOWNLOAD_FAILED_MESSAGE),
      actions: [error instanceof ImportRefusedError ? 'goToData' : 'downloadProject', 'openJson'],
      ...(error instanceof ImportRefusedError && { refusal: true }),
      tone: 'danger',
    });
  }
}

function dialogCommands(deps: CommandDeps) {
  const applyInDialog = (call: TypedOperationCall, acknowledgedNotice?: string) =>
    applyOperationResult(deps, call, { acknowledgedNotice });
  const dialogEdits: DocumentEdits = {
    applyInDialog,
    startNew(project, delimited = false) {
      return startEditorChart(
        deps,
        typeof project === 'function'
          ? (theme) => validateNewDocument(project(theme))
          : validateNewDocument(project),
        { name: 'data' },
        delimited,
      );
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
  return {
    ...dialogCommands(deps),
    applyLive: (call, group) => applyOperationResult(deps, call, { group }).ok,
    closeEditGroup: (group) =>
      deps.dispatch(
        group === undefined ? { type: 'editGroupClosed' } : { type: 'editGroupClosed', group },
      ),
    applyAssistantCall: (call, reply) => applyAssistantCall(deps, call, reply),
    apply: (call) => applyWithNotice(deps, call),
    applyAll: (calls, label, onRefused) =>
      runOperations(
        deps,
        calls,
        onRefused ?? ((_message, result) => showNotice(deps, result)),
        label,
      ),
    confirmSocialLoss() {
      const loss = deps.getState().notice?.socialLoss;
      if (!loss) return false;
      const result = applySocialLossConfirmed(deps, loss);
      const [call] = loss.calls;
      if (!result.ok && call) reportOperationFailure(deps, call, result);
      return result.ok;
    },
    applySocialLossConfirmed: (change) => applySocialLossConfirmed(deps, change),
    undo: () => deps.dispatch({ type: 'undone' }),
    redo: () => deps.dispatch({ type: 'redone' }),
    chooseSample: (id) => chooseSample(deps, id),
    rename(title) {
      runOperation(deps, { name: 'document.rename', input: { title } }, (_message, result) =>
        showNotice(deps, result),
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
    exportImage: (options, previewWidth) => exportImage(deps, options, previewWidth),
    downloadData: () => downloadData(deps),
    downloadPrepared: (format) => downloadPrepared(deps, format),
    downloadEmbed: () => downloadCurrentEmbed(deps),
    openTestEmbed: () => testCurrentEmbed(deps),
    downloadProject: () => downloadProject(deps),
    saveFile,
  };
}
