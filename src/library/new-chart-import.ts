/** Builds a new chart project from supported library import text. */

import { clarity } from '@opendata-ai/openchart-core';
import { type ImportedData, importDelimited } from '../core/document';
import { MAX_PROJECT_BYTES, newProject, parseProject, type StudioProject } from '../core/project';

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
  throw new Error('Choose a CSV, TSV or JSON file.');
}

function asTable({ fields, key, rows }: ImportedData): StudioProject {
  return newProject({
    type: 'table',
    theme: clarity,
    watermark: false,
    mobileLayout: 'priority',
    rowKey: key,
    fields: {
      ...Object.fromEntries(Object.entries(fields).map(([field, type]) => [field, { type }])),
      [key]: { type: 'text', role: 'identity' },
    },
    data: rows,
    columns: Object.keys(fields).map((field) => ({ key: field, label: field, sortable: true })),
    pagination: { pageSize: 10 },
    chrome: { title: 'Untitled chart' },
  });
}

/**
 * Starts a table from CSV or TSV, or opens a JSON spec or Studio project.
 * @throws Error, SyntaxError, NewerProjectError or ProjectUpgradeError when the import exceeds
 * its limits or cannot be read, validated or upgraded.
 */
export function parseNewChartImport(text: string): StudioProject {
  return text.trimStart().startsWith('{')
    ? parseProject(text.replace(/^\uFEFF/, ''))
    : asTable(importDelimited(text));
}

function parseJson(text: string): StudioProject {
  try {
    return parseProject(text.replace(/^\uFEFF/, ''));
  } catch (cause) {
    if (cause instanceof SyntaxError) {
      throw new Error('This file is not valid JSON. Check the file and try again.', { cause });
    }
    throw cause;
  }
}

/**
 * Reads a dropped or chosen file using its extension or media type.
 * @throws Error, NewerProjectError or ProjectUpgradeError when the file is unsupported,
 * exceeds an import limit, cannot be read or does not contain a supported dataset or project.
 */
export async function readChartImportFile(file: File): Promise<StudioProject> {
  const format = importFormat(file);
  if (file.size > MAX_PROJECT_BYTES) {
    throw new Error(
      'Choose a project smaller than 20 MB. CSV, TSV and plain JSON are limited to 5 MB.',
    );
  }
  let text: string;
  try {
    text = await file.text();
  } catch (cause) {
    throw new Error('The file could not be read. Try choosing it again.', { cause });
  }
  return format === 'json' ? parseJson(text) : asTable(importDelimited(text));
}
