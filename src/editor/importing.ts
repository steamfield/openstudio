/** Parses import and JSON dialog inputs and applies their edits. */

import type { VizSpec } from '@opendata-ai/openchart-core';
import { checkImportSize, importDelimited, MAX_IMPORT_ROWS, sameRows } from '../core/document';
import { isJsonDocument, newChartFromText } from '../core/new-chart';
import type { OperationCall } from '../core/operations/types';
import { newProject, type StudioProject, validateProjectSpec } from '../core/project';
import { isSupported, type SupportedSpec } from '../core/spec-kind';
import type { CommandDeps, ImportOptions } from './commands';

/** The validating edits an import ends in; each throws the reason when it refuses the edit. */
export interface DocumentEdits {
  /**
   * Starts a separate chart with `next`.
   * @throws Error when `next` does not serialize or validate.
   */
  commit(next: StudioProject): undefined | Promise<boolean>;
  /**
   * Puts `next` in the present project and derives its chart type, keeping the source and recipe.
   * @throws {Error} When `next` changes prepared rows, cannot serialize, or is invalid.
   */
  change(next: VizSpec): void;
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
 * @throws {SyntaxError} When an imported document is malformed JSON.
 * @throws {Error} When the import is refused. The dialog stays open with its input.
 */
export function importDocument(
  deps: CommandDeps,
  text: string,
  options: ImportOptions,
  applyInDialog: (call: OperationCall) => void,
  startNew: (project: StudioProject, delimited?: boolean) => Promise<boolean>,
): boolean | Promise<boolean> {
  if (isJsonDocument(text)) return startNew(newChartFromText(text));
  if (options.mode === 'new') return startNew(newChartFromText(text), true);
  const imported = importDelimited(text);
  applyInDialog({ name: 'data.replaceData', input: { imported, mapping: options.mapping } });
  deps.dispatch({ type: 'imported', kind: 'replace' });
  deps.navigate({ name: 'data' });
  return true;
}

/**
 * Applies an edited design or starts a new document on Data when there are new rows.
 * @throws {SyntaxError} When the text is malformed JSON.
 * @throws {Error} When the JSON is invalid, unsupported, too large, would change
 *   prepared rows, or `edits` refuses it; the dialog stays open.
 */
export function applyJson(
  deps: CommandDeps,
  edits: DocumentEdits,
  text: string,
): undefined | Promise<boolean> {
  const spec = parseJsonSpec(text);
  const project = deps.getState().history.present;
  if (project.recipe.length || sameRows(spec.data, project.spec.data)) {
    edits.change(spec);
    deps.dispatch({ type: 'dialogClosed' });
    return;
  }
  return edits.commit(newProject(spec));
}
