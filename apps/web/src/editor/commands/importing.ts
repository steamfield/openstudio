/** Parses import and JSON dialog inputs and applies their edits. */

import {
  checkImportSize,
  type ImportedData,
  importDelimited,
  MAX_IMPORT_ROWS,
  sameRows,
} from '@openstudio/core/document';
import { ImportRefusedError, ProjectFormatError, type Result } from '@openstudio/core/errors';
import { isJsonDocument, newChartFromText, tableProject } from '@openstudio/core/new-chart';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { OperationResult } from '@openstudio/core/operations/types';
import { newProject, type StudioProject, validateProjectSpec } from '@openstudio/core/project';
import { isSupported, type SupportedSpec } from '@openstudio/core/spec-kind';
import { defaultTheme } from '../../themes/theme-library';
import type { CommandDeps, ImportOptions } from './commands';

/** The actions an import or JSON edit can take. */
export interface DocumentEdits {
  /**
   * Starts a separate chart with `next`, resolving with the reason when it
   * cannot open: the open chart could not be saved first, or the new chart
   * could not be created. Shows nothing; the dialog shows the reason.
   * @throws {ProjectFormatError} When `next` does not validate.
   * @throws {ImportRefusedError} When `next` is over the size limit.
   */
  startNew(next: StudioProject, delimited?: boolean): Promise<Result>;
  /** Applies a named operation to the open chart and returns its result. */
  applyInDialog(call: TypedOperationCall): OperationResult;
}

const INVALID_JSON = 'This is not valid JSON. Check it and try again.';

const DONE: Result = { ok: true, value: undefined };

/** Whether `error` is an expected refusal whose message is written for the author. */
function isRefusal(error: unknown): error is Error {
  return (
    error instanceof ProjectFormatError ||
    error instanceof ImportRefusedError ||
    error instanceof SyntaxError
  );
}

/** A refused operation as a failed {@link Result}. */
function failedResult(refused: Extract<OperationResult, { ok: false }>): Result {
  return { ok: false, message: refused.message, cause: refused.cause };
}

/**
 * Runs `attempt` and turns an expected refusal it throws into a failed result.
 * @throws Whatever else `attempt` throws; that is a bug for the dialog to report.
 */
async function refusing(attempt: () => Promise<Result>): Promise<Result> {
  try {
    return await attempt();
  } catch (error) {
    if (isRefusal(error)) return { ok: false, message: error.message, cause: error };
    throw error;
  }
}

/**
 * Parses `text` as JSON.
 * @throws {SyntaxError} With a fixed sentence and the parser's error as `cause`.
 */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (cause) {
    if (cause instanceof SyntaxError) throw new SyntaxError(INVALID_JSON, { cause });
    throw cause;
  }
}

/**
 * The spec an edited JSON document holds, checked against Studio's limits.
 * @throws {SyntaxError} When the text is malformed JSON, with a fixed sentence.
 * @throws {ImportRefusedError} When the JSON is too large or has too many rows.
 * @throws {ProjectFormatError} When the JSON is invalid or unsupported.
 */
function parseJsonSpec(text: string): SupportedSpec {
  checkImportSize(text);
  const result = validateProjectSpec(parseJson(text));
  if (!result.valid || !result.normalized)
    throw new ProjectFormatError(result.errors.map((error) => error.message).join('\n'));
  if (!isSupported(result.normalized))
    throw new ProjectFormatError('Studio supports charts, maps, and tables.');
  if (result.normalized.data.length > MAX_IMPORT_ROWS)
    throw new ImportRefusedError('Studio accepts up to 20,000 rows.');
  return result.normalized;
}

/**
 * Imports a table that is already read, from delimited text or a workbook sheet: starts a new
 * table chart from it, or replaces the current chart's rows with `options.mapping` and opens
 * Data. Resolves with the reason when the replace is refused or the new chart cannot be
 * started; the dialog stays open and shows the reason, and nothing changes.
 * @throws Whatever an unexpected failure throws, for the dialog to report.
 */
export function importTable(
  deps: CommandDeps,
  imported: ImportedData,
  options: ImportOptions,
  edits: DocumentEdits,
): Promise<Result> {
  return refusing(async () => {
    if (options.mode === 'new') {
      const theme = deps.chart ? await defaultTheme(deps.chart.themes) : null;
      return edits.startNew(tableProject(imported, theme ?? undefined), true);
    }
    const replaced = edits.applyInDialog({
      name: 'data.replaceData',
      input: { imported, mapping: options.mapping },
    });
    if (!replaced.ok) return failedResult(replaced);
    deps.dispatch({ type: 'imported' });
    deps.navigate({ name: 'data' });
    return DONE;
  });
}

/**
 * Starts a chart for JSON, or imports delimited text through {@link importTable}: a new chart
 * or a replace of the current chart's rows. Resolves with the reason when the import is refused
 * or the new chart cannot be started; the dialog stays open with its input and shows the reason.
 * @throws Whatever an unexpected failure throws, for the dialog to report.
 */
export function importDocument(
  deps: CommandDeps,
  text: string,
  options: ImportOptions,
  edits: DocumentEdits,
): Promise<Result> {
  return refusing(async () => {
    if (isJsonDocument(text)) return edits.startNew(newChartFromText(text));
    return importTable(deps, importDelimited(text), options, edits);
  });
}

/**
 * Applies an edited design, or starts a new document on Data when there are new
 * rows. Resolves with the reason when the JSON is refused; the dialog stays open
 * and shows it.
 * @throws Whatever an unexpected failure throws, for the dialog to report.
 */
export function applyJson(deps: CommandDeps, edits: DocumentEdits, text: string): Promise<Result> {
  return refusing(async () => {
    const spec = parseJsonSpec(text);
    const project = deps.getState().history.present;
    if (project.recipe.length || sameRows(spec.data, project.spec.data)) {
      const replaced = edits.applyInDialog({ name: 'document.replaceSpec', input: { spec } });
      if (!replaced.ok) return failedResult(replaced);
      deps.dispatch({ type: 'dialogClosed' });
      return DONE;
    }
    return edits.startNew(newProject(spec));
  });
}
