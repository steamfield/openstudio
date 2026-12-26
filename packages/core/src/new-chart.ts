/** Builds the project a new chart starts from, shared by the library and the editor's import. */

import type { FieldMetadata, TableSpec } from '@opendata-ai/openchart-core';
import { withUnitDefaults } from './chart-types/unit-defaults';
import { type ImportedData, importDelimited } from './document';
import { IDENTITY_KEY } from './import/table';
import { chartSnapshot } from './opendata/chart-result';
import { newProject, parseProject, type StudioProject } from './project';
import { isPercentFormat } from './reading/numbers';
import { STARTER_TITLE } from './starter-title';
import { CLARITY_SNAPSHOT } from './theme/built-in';
import { startedInTheme } from './theme/chart-theme';
import type { StartingTheme } from './theme/types';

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

/** The field metadata for each imported column, marking percent columns as percents. */
function importedFields(imported: ImportedData): Record<string, FieldMetadata> {
  return Object.fromEntries(
    Object.entries(imported.fields).map(([key, type]) => [
      key,
      isPercentFormat(imported.columns?.[key]?.format)
        ? { type, representation: 'percent' }
        : { type },
    ]),
  );
}

/**
 * A new table document that shows every imported column, keeping how each column was read in
 * `columns` when the import says. Its formats and phone layout are chosen from the rows. With
 * `theme`, the table starts in that theme instead of Clarity.
 * @throws {ProjectFormatError} When the imported rows do not make a supported table.
 */
export function tableProject(imported: ImportedData, theme?: StartingTheme): StudioProject {
  const table: TableSpec = {
    type: 'table',
    // The layout is measured in the theme's own fonts.
    theme: theme?.config ?? CLARITY_SNAPSHOT,
    watermark: true,
    rowKey: imported.key,
    fields: {
      ...importedFields(imported),
      [imported.key]: { type: 'text', role: 'identity' },
    },
    data: imported.rows,
    columns: Object.keys(imported.fields).map((key) => ({ key, label: key, sortable: true })),
    pagination: { pageSize: 10 },
    chrome: {
      title: STARTER_TITLE,
    },
  };
  const born = newProject(withUnitDefaults(table, { columns: imported.columns }));
  const project = theme ? startedInTheme(born, theme) : born;
  return imported.columns ? { ...project, columns: imported.columns } : project;
}

/**
 * A table chart titled `title` with no columns yet, for data still to come (such as a find-data
 * request's). OpenChart refuses a spec with no data rows, so the table holds one row carrying only
 * its identity. With `theme`, the table starts in that theme instead of Clarity.
 */
export function pendingTableProject(title: string, theme?: StartingTheme): StudioProject {
  const placeholder = { [IDENTITY_KEY]: crypto.randomUUID() };
  const project = tableProject({ rows: [placeholder], fields: {}, key: IDENTITY_KEY }, theme);
  return { ...project, spec: { ...project.spec, chrome: { ...project.spec.chrome, title } } };
}

/**
 * Opens an OpenData chart result, a JSON spec or Studio project, or starts a table from CSV or
 * TSV. `theme` applies only to a table started from delimited text; a chart result, spec or
 * project keeps its own theme.
 * @throws {SyntaxError} When the text is JSON that does not parse.
 * @throws {Error} When the import exceeds its limits or cannot be validated or upgraded.
 */
export function newChartFromText(text: string, theme?: StartingTheme): StudioProject {
  if (!isJsonDocument(text)) return tableProject(importDelimited(text), theme);
  const snapshot = chartSnapshot(text);
  if (snapshot) return snapshot.project;
  try {
    return parseProject(text.replace(/^﻿/, ''));
  } catch (cause) {
    if (cause instanceof SyntaxError)
      throw new SyntaxError('This is not valid JSON. Check it and try again.', { cause });
    throw cause;
  }
}
