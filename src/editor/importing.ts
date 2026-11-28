import { clarity, type VizSpec } from '@opendata-ai/openchart-core';
import {
  checkImportSize,
  type ImportedData,
  importDelimited,
  MAX_IMPORT_ROWS,
} from '../core/document';
import {
  newProject,
  parseProject,
  replaceSource,
  type StudioProject,
  validateProjectSpec,
} from '../core/project';
import { isSupported, type SupportedSpec } from '../Preview';
import type { CommandDeps, ImportOptions } from './commands';
import { startDocument } from './start-chart';
import type { ImportKind } from './state';

/**
 * Turning imported text into a project: the import dialog's text and the JSON
 * dialog's edited spec. The parsers are pure; the two commands at the end
 * commit what they produce.
 */

/** The validating edits an import ends in; each throws the reason when it refuses the edit. */
export interface DocumentEdits {
  /**
   * Makes `next` the present.
   * @throws When `next` does not serialize or validate.
   */
  commit(next: StudioProject): void;
  /**
   * Puts `next` in the present project, keeping the source and preparation.
   * @throws When `next` is unsupported or invalid.
   */
  change(next: VizSpec): void;
}

// The arrow is escaped because the design rules reserve literal arrows for icons;
// the message text is the old editor's, unchanged.
const PREPARED_ROWS_MESSAGE =
  'This JSON changes prepared rows. Choose Import data, then Start a new document, to replace the source. Appearance-only edits preserve your source and preparation.';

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
 * The document `text` produces: a parsed project or spec, a new table, or the
 * current design with its rows replaced.
 * @throws When the text cannot be parsed or a replaced field has no matching column.
 */
function importedProject(
  text: string,
  options: ImportOptions,
  current: StudioProject,
): StudioProject {
  if (isJsonText(text)) return parseProject(text);
  const imported = importDelimited(text);
  if (options.mode === 'replace') return replaceSource(current, imported, options.mapping);
  return tableProject(imported);
}

/**
 * The spec an edited JSON document holds, checked against Studio's limits.
 * @throws When the JSON is too large, invalid, unsupported, or has too many rows.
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
 * @throws When `text` cannot be parsed or `edits` refuses its document; nothing
 *   is committed or reset, and the dialog stays open.
 */
export function importDocument(
  deps: CommandDeps,
  edits: DocumentEdits,
  text: string,
  options: ImportOptions,
): void {
  const kind: ImportKind = isJsonText(text) ? 'project' : options.mode;
  const project = importedProject(text, options, deps.getState().history.present);
  if (options.mode === 'new') {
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
    return;
  }
  edits.commit(project);
  deps.dispatch({ type: 'imported', kind });
  deps.navigate({ name: 'data' });
}

/**
 * Applies an edited spec and closes the dialog: an appearance edit keeps the
 * source and preparation, new rows start a new document.
 * @throws When the JSON is invalid, unsupported, too large, would change
 *   prepared rows, or `edits` refuses it; the dialog stays open.
 */
export function applyJson(deps: CommandDeps, edits: DocumentEdits, text: string): void {
  const spec = parseJsonSpec(text);
  const project = deps.getState().history.present;
  const { preparation } = project;
  if (JSON.stringify(spec.data) === JSON.stringify(project.spec.data)) edits.change(spec);
  else if (preparation.summary || preparation.filter) throw new Error(PREPARED_ROWS_MESSAGE);
  else edits.commit(newProject(spec));
  deps.dispatch({ type: 'dialogClosed' });
}
