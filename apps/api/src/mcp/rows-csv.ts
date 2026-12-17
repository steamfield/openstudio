import { ImportRefusedError } from '@openstudio/core/errors';
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from '@openstudio/core/import/limits';
import { isPlainObjectList } from '@openstudio/core/project-format/fields';

const encoder = new TextEncoder();

/**
 * One bounded example shown when rows are not objects keyed by column name, such as the array rows
 * an OpenData result carries. Fixed text with no submitted values, shared by the request schema and
 * this converter so both protocols read the same.
 */
export const KEYED_ROWS_MESSAGE =
  'Supply rows keyed by column name. For OpenData, check that column names are unique and each row has one value per column. Then use rows.map(row => Object.fromEntries(columns.map((name, i) => [name, row[i]]))).';

function checkCsvBytes(bytes: number): void {
  if (bytes > MAX_IMPORT_BYTES)
    throw new ImportRefusedError(
      'These rows come to more than 5 MB as CSV. Send fewer rows or columns.',
    );
}

/** The first correction for an entire result, without echoing a field name or a value. */
export function cellProblem(rows: Record<string, unknown>[]): string | undefined {
  for (const row of rows) {
    for (const value of Object.values(row)) {
      if (
        value != null &&
        typeof value !== 'string' &&
        typeof value !== 'boolean' &&
        !Number.isFinite(value)
      )
        return 'Row values must be text, finite numbers, booleans or null.';
    }
  }
  return undefined;
}

function csvCell(value: unknown, budget: { bytes: number }, heading = false): string {
  const text = String(value ?? '');
  const quoted = heading || /[",;\t\r\n]/.test(text);
  budget.bytes += encoder.encode(text).byteLength + (quoted ? 2 : 0);
  for (let index = text.indexOf('"'); index !== -1; index = text.indexOf('"', index + 1))
    budget.bytes++;
  checkCsvBytes(budget.bytes);
  return quoted ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Bound sparse expansion before allocating the rectangular CSV, then count UTF-8 bytes. */
export function rowsText(rows: unknown): string {
  if (!isPlainObjectList(rows)) throw new ImportRefusedError(KEYED_ROWS_MESSAGE);
  if (rows.length === 0) throw new ImportRefusedError('Supply at least one row.');
  if (rows.length > MAX_IMPORT_ROWS)
    throw new ImportRefusedError('Studio accepts up to 20,000 rows.');
  const problem = cellProblem(rows);
  if (problem) throw new ImportRefusedError(problem);
  const columns = [...new Set(rows.flatMap(Object.keys))];
  const budget = {
    bytes: (rows.length + 1) * Math.max(0, columns.length - 1) + rows.length,
  };
  checkCsvBytes(budget.bytes);
  const lines = [columns.map((column) => csvCell(column, budget, true)).join(',')];
  for (const row of rows)
    lines.push(
      columns
        .map((column) => csvCell(Object.hasOwn(row, column) ? row[column] : undefined, budget))
        .join(','),
    );
  return lines.join('\n');
}
