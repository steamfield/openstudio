/** Reads a file dropped or chosen on the new-chart screen into a chart project. */

import { importDelimited } from '../core/document';
import { ImportRefusedError, ProjectFormatError } from '../core/errors';
import { tableProject } from '../core/new-chart';
import { MAX_PROJECT_BYTES, parseProject, type StudioProject } from '../core/project';

const JSON_MEDIA_TYPE = 'application/json';
const DELIMITED_MEDIA_TYPES = ['text/csv', 'text/tab-separated-values'];

/** File types supported by the library's import chooser. */
export const CHART_IMPORT_TYPES = [
  '.csv',
  '.tsv',
  '.json',
  ...DELIMITED_MEDIA_TYPES,
  JSON_MEDIA_TYPE,
];

function importFormat(file: File): 'json' | 'delimited' {
  const name = file.name.toLowerCase();
  if (name.endsWith('.json')) return 'json';
  if (name.endsWith('.csv') || name.endsWith('.tsv')) return 'delimited';
  if (file.type === JSON_MEDIA_TYPE) return 'json';
  if (DELIMITED_MEDIA_TYPES.includes(file.type)) return 'delimited';
  throw new ImportRefusedError('Choose a CSV, TSV or JSON file.');
}

function parseJson(text: string): StudioProject {
  try {
    return parseProject(text.replace(/^\uFEFF/, ''));
  } catch (cause) {
    if (cause instanceof SyntaxError) {
      throw new ProjectFormatError('This file is not valid JSON. Check the file and try again.', {
        cause,
      });
    }
    throw cause;
  }
}

/**
 * Reads a dropped or chosen file using its extension or media type.
 * @throws ImportRefusedError, ProjectFormatError, NewerProjectError or ProjectUpgradeError when the file is unsupported,
 * exceeds an import limit, cannot be read or does not contain a supported dataset or project.
 */
export async function readChartImportFile(file: File): Promise<StudioProject> {
  const format = importFormat(file);
  if (file.size > MAX_PROJECT_BYTES) {
    throw new ImportRefusedError(
      'Choose a project smaller than 20 MB. CSV, TSV and plain JSON are limited to 5 MB.',
    );
  }
  let text: string;
  try {
    text = await file.text();
  } catch (cause) {
    throw new ImportRefusedError('The file could not be read. Try choosing it again.', { cause });
  }
  return format === 'json' ? parseJson(text) : tableProject(importDelimited(text));
}
