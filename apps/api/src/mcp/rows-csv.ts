import { ImportRefusedError } from '@openstudio/core/errors';
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from '@openstudio/core/import/limits';
import { isPlainObjectList } from '@openstudio/core/project-format/fields';

const encoder = new TextEncoder();

function checkCsvBytes(bytes: number): void {
  if (bytes > MAX_IMPORT_BYTES)
    throw new ImportRefusedError(
      'These rows come to more than 5 MB as CSV. Send fewer rows or columns.',
    );
}

function csvCell(value: unknown, budget: { bytes: number }, heading = false): string {
  if (
    value !== undefined &&
    value !== null &&
    typeof value !== 'string' &&
    typeof value !== 'number' &&
    typeof value !== 'boolean'
  )
    throw new ImportRefusedError('Row values must be text, numbers, booleans or null.');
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
  if (!isPlainObjectList(rows))
    throw new ImportRefusedError('Supply rows as an array of plain objects keyed by column name.');
  if (rows.length > MAX_IMPORT_ROWS)
    throw new ImportRefusedError('Studio accepts up to 20,000 rows.');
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
