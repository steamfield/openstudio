import { ImportRefusedError } from '@openstudio/core/errors';
import { describe, expect, it } from 'vitest';
import { workbookBytes } from '../test/xlsx-fixture';
import { readWorkbook } from './xlsx';

/** The error `readWorkbook` rejects with for `bytes`, failing when it reads the workbook. */
async function refusal(bytes: Uint8Array<ArrayBuffer>): Promise<Error> {
  const outcome = await readWorkbook(bytes.buffer).then(
    (workbook) => workbook,
    (error: unknown) => error,
  );
  if (!(outcome instanceof Error))
    throw new Error(`Expected a refusal but read ${JSON.stringify(outcome)}.`);
  return outcome;
}

describe('readWorkbook', () => {
  it('reads one sheet to cells that keep their numbers, dates and text', async () => {
    const bytes = workbookBytes([
      {
        name: 'Budget',
        rows: [
          ['Region', 'Budget', 'Approved'],
          ['North', 1234.5, new Date(Date.UTC(2023, 2, 4))],
          ['South', -20, new Date(Date.UTC(2023, 11, 31))],
        ],
      },
    ]);
    expect(await readWorkbook(bytes.buffer)).toEqual({
      sheets: [
        {
          name: 'Budget',
          cells: [
            ['Region', 'Budget', 'Approved'],
            ['North', 1234.5, new Date(Date.UTC(2023, 2, 4))],
            ['South', -20, new Date(Date.UTC(2023, 11, 31))],
          ],
        },
      ],
    });
  });

  it('lists every sheet in the workbook’s order, each with its own cells', async () => {
    const bytes = workbookBytes([
      { name: '2024', rows: [['Region'], ['West']] },
      { name: '2023', rows: [['Region'], ['East']] },
    ]);
    expect(await readWorkbook(bytes.buffer)).toEqual({
      sheets: [
        { name: '2024', cells: [['Region'], ['West']] },
        { name: '2023', cells: [['Region'], ['East']] },
      ],
    });
  });

  it('refuses a workbook whose only sheet is empty', async () => {
    const error = await refusal(workbookBytes([{ name: 'Sheet1', rows: [] }]));
    expect(error).toBeInstanceOf(ImportRefusedError);
    expect(error.message).toBe('This workbook has no rows to import.');
  });

  it('refuses a file that is not a workbook', async () => {
    const text = new TextEncoder().encode('Region,Budget\nNorth,1234.5');
    const error = await refusal(new Uint8Array(text));
    expect(error).toBeInstanceOf(ImportRefusedError);
    expect(error.message).toBe(
      'This file is not an Excel workbook. Choose an .xlsx file, or save it as one first.',
    );
  });

  it('refuses a sheet over 20,000 rows with the sheet sentence', async () => {
    const rows = Array.from({ length: 21_000 }, (_, i) => (i === 0 ? ['n'] : [i]));
    const error = await refusal(workbookBytes([{ name: 'Big', rows }]));
    expect(error).toBeInstanceOf(ImportRefusedError);
    expect(error.message).toBe('This sheet has 21,000 rows. Studio accepts up to 20,000 rows.');
  });
});
