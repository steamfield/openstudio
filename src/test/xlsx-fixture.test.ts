import readXlsxFile from 'read-excel-file/universal';
import { describe, expect, it } from 'vitest';
import { workbookBytes, workbookFile } from './xlsx-fixture';

/** The fixture builder checked against the reader lane 3/d uses, so its workbooks are real ones. */

describe('xlsx fixtures', () => {
  it('reads back every sheet in order with numbers, dates, text, booleans and gaps', async () => {
    const bytes = workbookBytes([
      {
        name: '2023',
        rows: [
          ['Region', 'Budget', 'Approved', 'Signed', 'Note'],
          ['North & “East”', 1234.5, new Date(Date.UTC(2023, 2, 4)), true, null],
          ['South', -20, new Date(Date.UTC(2023, 11, 31)), false, 'late'],
        ],
      },
      { name: '2024', rows: [['Region'], ['West']] },
      { name: 'Empty', rows: [] },
    ]);
    expect(await readXlsxFile(bytes.buffer)).toEqual([
      {
        sheet: '2023',
        data: [
          ['Region', 'Budget', 'Approved', 'Signed', 'Note'],
          ['North & “East”', 1234.5, new Date(Date.UTC(2023, 2, 4)), true, null],
          ['South', -20, new Date(Date.UTC(2023, 11, 31)), false, 'late'],
        ],
      },
      { sheet: '2024', data: [['Region'], ['West']] },
      { sheet: 'Empty', data: [] },
    ]);
  });

  it('hands over the same workbook as a named .xlsx file', async () => {
    const file = workbookFile([{ name: 'Sheet1', rows: [['a'], [1]] }]);
    expect(file.name).toBe('budget.xlsx');
    expect(await readXlsxFile(await file.arrayBuffer())).toEqual([
      { sheet: 'Sheet1', data: [['a'], [1]] },
    ]);
  });
});
