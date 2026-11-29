/** Parses import and JSON dialog inputs and applies their edits. */

import { checkImportSize, importDelimited, MAX_IMPORT_ROWS, sameRows } from '../../core/document';
import { isJsonDocument, newChartFromText } from '../../core/new-chart';
import type { OperationCall, OperationResult } from '../../core/operations/types';
import { newProject, type StudioProject, validateProjectSpec } from '../../core/project';
import { isSupported, type SupportedSpec } from '../../core/spec-kind';
import type { CommandDeps, ImportOptions } from './commands';

/** The actions an import or JSON edit can take. */
export interface DocumentEdits {
  /**
   * Starts a separate chart with `next`, resolving true once it opens.
   * @throws {Error} When `next` does not serialize or validate; the promise
   *   rejects with the reason when the open chart cannot be saved first or the
   *   new chart cannot be created.
   */
  startNew(next: StudioProject, delimited?: boolean): Promise<true>;
  /** Applies a named operation to the open chart and returns its result. */
  applyInDialog(call: OperationCall): OperationResult;
}

/**
 * The spec an edited JSON document holds, checked against Studio's limits.
 * @throws {SyntaxError} When the text is malformed JSON.
 * @throws {Error} When the JSON is too large, invalid, unsupported, or has too many rows.
 */
function parseJsonSpec(text: string): SupportedSpec {
  checkImportSize(text);
  const result = validateProjectSpec(JSON.parse(text));
  if (!result.valid || !result.normalized)
    throw new Error(result.errors.map((error) => error.message).join('\n'));
  if (!isSupported(result.normalized)) throw new Error('Studio supports charts, maps, and tables.');
  if (result.normalized.data.length > MAX_IMPORT_ROWS)
    throw new Error('Studio accepts up to 20,000 rows.');
  return result.normalized;
}

/**
 * Starts a chart for JSON and new data, or replaces the current chart's rows.
 * Returns or resolves true on success.
 * @throws {SyntaxError} When an imported document is malformed JSON.
 * @throws {Error} When the import is refused, or rejects when the new chart
 *   cannot be started. The dialog stays open with its input and the reason.
 */
export function importDocument(
  deps: CommandDeps,
  text: string,
  options: ImportOptions,
  edits: DocumentEdits,
): boolean | Promise<boolean> {
  if (isJsonDocument(text)) return edits.startNew(newChartFromText(text));
  if (options.mode === 'new') return edits.startNew(newChartFromText(text), true);
  const imported = importDelimited(text);
  const replaced = edits.applyInDialog({
    name: 'data.replaceData',
    input: { imported, mapping: options.mapping },
  });
  if (!replaced.ok) throw new Error(replaced.message);
  deps.dispatch({ type: 'imported', kind: 'replace' });
  deps.navigate({ name: 'data' });
  return true;
}

/**
 * Applies an edited design, or starts a new document on Data when there are new
 * rows and resolves true once it opens.
 * @throws {SyntaxError} When the text is malformed JSON.
 * @throws {Error} When the JSON is invalid, unsupported, too large, would change
 *   prepared rows, or `edits` refuses it, or rejects when the new chart cannot
 *   be started; the dialog stays open with the reason.
 */
export function applyJson(
  deps: CommandDeps,
  edits: DocumentEdits,
  text: string,
): undefined | Promise<boolean> {
  const spec = parseJsonSpec(text);
  const project = deps.getState().history.present;
  if (project.recipe.length || sameRows(spec.data, project.spec.data)) {
    const replaced = edits.applyInDialog({ name: 'document.replaceSpec', input: { spec } });
    if (!replaced.ok) throw new Error(replaced.message);
    deps.dispatch({ type: 'dialogClosed' });
    return;
  }
  return edits.startNew(newProject(spec));
}
