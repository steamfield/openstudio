/**
 * Reads a file dropped or chosen on the new-chart screen into a chart project, or into the sheets
 * of a workbook when the author has to say which one to import.
 */

import { importDelimited } from '@openstudio/core/document';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { tableFromCells } from '@openstudio/core/import/table';
import { tableProject } from '@openstudio/core/new-chart';
import { type ChartSnapshot, chartSnapshot } from '@openstudio/core/opendata/chart-result';
import { MAX_PROJECT_BYTES, parseProject, type StudioProject } from '@openstudio/core/project';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { isWorkbookFile, readDataFile, XLSX_MEDIA_TYPE } from '../charts/read-data-file';
import type { WorkbookSheet } from '../charts/xlsx';
import { defaultTheme } from '../themes/theme-library';

const JSON_MEDIA_TYPE = 'application/json';
const DELIMITED_MEDIA_TYPES = ['text/csv', 'text/tab-separated-values'];

/** File types supported by the library's import chooser. */
export const CHART_IMPORT_TYPES = [
  '.csv',
  '.tsv',
  '.xlsx',
  '.json',
  ...DELIMITED_MEDIA_TYPES,
  XLSX_MEDIA_TYPE,
  JSON_MEDIA_TYPE,
];

/** What a chosen file opens: a project, a snapshot for review, or sheets to choose from. */
export type ChartImport =
  | { kind: 'snapshot'; snapshot: ChartSnapshot }
  | { kind: 'project'; project: StudioProject }
  | { kind: 'workbook'; sheets: WorkbookSheet[] };

/**
 * The format of `file` by its extension, else its media type.
 * @throws {ImportRefusedError} When it is none of the accepted formats.
 */
export function importFormat(file: File): 'json' | 'delimited' | 'workbook' {
  const name = file.name.toLowerCase();
  if (name.endsWith('.json')) return 'json';
  if (name.endsWith('.csv') || name.endsWith('.tsv')) return 'delimited';
  if (isWorkbookFile(file)) return 'workbook';
  if (file.type === JSON_MEDIA_TYPE) return 'json';
  if (DELIMITED_MEDIA_TYPES.includes(file.type)) return 'delimited';
  throw new ImportRefusedError('Choose a CSV, TSV, XLSX or JSON file.');
}

function parseJson(text: string): StudioProject {
  try {
    return parseProject(text.replace(/^﻿/, ''));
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
 * A new table chart from one workbook sheet, with its cells read as Excel typed them.
 * @throws {ImportRefusedError} or {ProjectFormatError} When the sheet's cells do not make a table.
 */
export async function sheetProject(
  sheet: WorkbookSheet,
  themes: ThemeStore,
): Promise<StudioProject> {
  const imported = tableFromCells(sheet.cells);
  return tableProject(imported, (await defaultTheme(themes)) ?? undefined);
}

/**
 * Reads a dropped or chosen file using its extension or media type.
 * @throws ImportRefusedError, ProjectFormatError, NewerProjectError or ProjectUpgradeError when the file is unsupported,
 * exceeds an import limit, cannot be read or does not contain a supported dataset or project.
 */
export async function readChartImportFile(file: File, themes: ThemeStore): Promise<ChartImport> {
  const format = importFormat(file);
  if (file.size > MAX_PROJECT_BYTES) {
    throw new ImportRefusedError(
      'Choose a project smaller than 20 MB. CSV, TSV and plain JSON are limited to 5 MB.',
    );
  }
  const contents = await readDataFile(file);
  if (contents.kind === 'workbook') return { kind: 'workbook', sheets: contents.sheets };
  if (format === 'json') {
    const snapshot = chartSnapshot(contents.text);
    if (snapshot) return { kind: 'snapshot', snapshot };
    return { kind: 'project', project: parseJson(contents.text) };
  }
  const project = tableProject(
    importDelimited(contents.text),
    (await defaultTheme(themes)) ?? undefined,
  );
  return { kind: 'project', project };
}
