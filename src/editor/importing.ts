/** Parses import and JSON dialog inputs and applies their edits. */

import { clarity, type VizSpec } from '@opendata-ai/openchart-core';
import {
  checkImportSize,
  type ImportedData,
  importDelimited,
  MAX_IMPORT_ROWS,
} from '../core/document';
import type { OperationCall } from '../core/operations/types';
import { newProject, parseProject, type StudioProject, validateProjectSpec } from '../core/project';
import { isSupported, type SupportedSpec } from '../core/spec-kind';
import type { CommandDeps, ImportOptions } from './commands';
import { startDocument } from './start-chart';

/** The validating edits an import ends in; each throws the reason when it refuses the edit. */
export interface DocumentEdits {
  /**
   * Makes `next` the present.
   * @throws Error when `next` does not serialize or validate.
   */
  commit(next: StudioProject): void;
  /**
   * Puts `next` in the present project and derives its chart type, keeping the source and recipe.
   * @throws {Error} When `next` changes prepared rows, cannot serialize, or is invalid.
   */
  change(next: VizSpec): void;
}

/** Whether `text` is a JSON document rather than delimited rows. */
function isJsonText(text: string): boolean {
  return text.trimStart().startsWith('{');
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
 * Commits the imported document, resets what belonged to the old one, and opens Data.
 * @throws {SyntaxError} When an imported document is malformed JSON.
 * @throws {Error} When the import is refused. The dialog stays open with its input.
 */
export function importDocument(
  deps: CommandDeps,
  edits: DocumentEdits,
  text: string,
  options: ImportOptions,
  applyInDialog: (call: OperationCall) => void,
): void {
  if (isJsonText(text)) {
    startImportedDocument(deps, edits, parseProject(text), 'project');
    return;
  }
  const imported = importDelimited(text);
  if (options.mode === 'new') {
    startImportedDocument(deps, edits, tableProject(imported), 'new');
    return;
  }
  applyInDialog({ name: 'data.replaceData', input: { imported, mapping: options.mapping } });
  deps.dispatch({ type: 'imported', kind: 'replace' });
  deps.navigate({ name: 'data' });
}

/**
 * Starts a document from a parsed import and opens Data.
 * @throws {Error} When the project cannot serialize or validate.
 */
function startImportedDocument(
  deps: CommandDeps,
  edits: DocumentEdits,
  project: StudioProject,
  kind: 'new' | 'project',
): void {
  startDocument(
    {
      commit(next) {
        edits.commit(next);
        return true;
      },
      resetDocumentState: () => deps.dispatch({ type: 'imported', kind }),
      navigate: deps.navigate,
    },
    project,
    { name: 'data' },
  );
}

/**
 * Applies an edited design or starts a new document on Data when there are new rows.
 * @throws {SyntaxError} When the text is malformed JSON.
 * @throws {Error} When the JSON is invalid, unsupported, too large, would change
 *   prepared rows, or `edits` refuses it; the dialog stays open.
 */
export function applyJson(deps: CommandDeps, edits: DocumentEdits, text: string): void {
  const spec = parseJsonSpec(text);
  const project = deps.getState().history.present;
  if (project.recipe.length || JSON.stringify(spec.data) === JSON.stringify(project.spec.data)) {
    edits.change(spec);
    deps.dispatch({ type: 'dialogClosed' });
    return;
  }
  startImportedDocument(deps, edits, newProject(spec), 'project');
}
