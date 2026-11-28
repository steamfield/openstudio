/** Builds the project a new chart starts from, shared by the library and the editor's import. */

import { clarity } from '@opendata-ai/openchart-core';
import { type ImportedData, importDelimited } from './document';
import { newProject, parseProject, type StudioProject } from './project';

/**
 * Whether pasted text is a JSON document rather than delimited rows. A leading brace alone is
 * not enough: a CSV header such as `{group},value` also starts with one.
 */
export function isJsonDocument(text: string): boolean {
  const trimmed = text.replace(/^﻿/, '').trimStart();
  if (!trimmed.startsWith('{')) return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    const [header = '', ...rest] = trimmed.split(/\r?\n/);
    const delimitedHeader = /[,\t]/.test(header) && !header.includes('":');
    return !(delimitedHeader && rest.some((line) => line.trim() !== ''));
  }
}

/** A new table document that shows every imported column. */
export function tableProject(imported: ImportedData): StudioProject {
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
 * Opens a JSON spec or Studio project, or starts a table from CSV or TSV.
 * @throws {SyntaxError} When the text is JSON that does not parse.
 * @throws {Error} When the import exceeds its limits or cannot be validated or upgraded.
 */
export function newChartFromText(text: string): StudioProject {
  if (!isJsonDocument(text)) return tableProject(importDelimited(text));
  try {
    return parseProject(text.replace(/^﻿/, ''));
  } catch (cause) {
    if (cause instanceof SyntaxError)
      throw new SyntaxError('This is not valid JSON. Check it and try again.', { cause });
    throw cause;
  }
}
