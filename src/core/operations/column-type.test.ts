import type { FieldMetadata } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { prepareProject, type StudioProject } from '../project';
import type { ColumnMeta } from '../project-format/types';
import { PLAIN_NUMBER } from '../reading/numbers';
import type { NumberFormat } from '../reading/types';

/** Deterministic row identities, so expected rows can be written out in full. */
function rowIds() {
  let next = 0;
  return () => `row-${++next}`;
}

/** A new table chart from pasted text, as the new-chart screen makes it. */
function pasted(text: string) {
  return tableProject(importDelimited(text, rowIds()));
}

const GERMAN: NumberFormat = { ...PLAIN_NUMBER, decimal: ',', group: '.' };

/** `start` with `column` holding `values` row by row and the given metadata, prepared again. */
function withColumn(
  start: StudioProject,
  column: string,
  values: unknown[],
  field: FieldMetadata,
  meta: ColumnMeta,
): StudioProject {
  return prepareProject(
    {
      ...start,
      source: start.source.map((row, i) => ({ ...row, [column]: values[i] })),
      sourceFields: { ...start.sourceFields, [column]: field },
      columns: { ...start.columns, [column]: meta },
    },
    start.recipe,
  );
}

describe('Reading a column as a type in a format', () => {
  it('keeps a number column’s values as written in its format when read as text', () => {
    const start = pasted('region;Rate\nNorth;1.234,5\nSouth;2.000');
    const text = { type: 'text' } as const;
    expectEdit(
      start,
      { name: 'data.setColumnType', input: { column: 'Rate', type: 'text', format: text } },
      withColumn(start, 'Rate', ['1.234,5', '2.000'], text, { importedAs: 'Rate', format: text }),
      'Read Rate as text',
    );
  });

  it('reads text as numbers in the chosen format and stores the format', () => {
    const textual = run(pasted('region;Rate\nNorth;1.234,5\nSouth;2.000'), 'data.setColumnType', {
      column: 'Rate',
      type: 'text',
    });
    if (!textual.ok) throw new Error(textual.message);
    const format = { type: 'number', number: GERMAN } as const;
    expectEdit(
      textual.project,
      { name: 'data.setColumnType', input: { column: 'Rate', type: 'number', format } },
      withColumn(
        textual.project,
        'Rate',
        [1234.5, 2000],
        { type: 'number' },
        {
          importedAs: 'Rate',
          format,
        },
      ),
      'Read Rate as number, as 1.234,5',
    );
  });

  it('re-reads a number column from its written text when its format changes', () => {
    const start = pasted('region,Amount\nNorth,1.234\nSouth,5.678');
    const format = { type: 'number', number: GERMAN } as const;
    expectEdit(
      start,
      { name: 'data.setColumnType', input: { column: 'Amount', type: 'number', format } },
      withColumn(
        start,
        'Amount',
        [1234, 5678],
        { type: 'number' },
        {
          importedAs: 'Amount',
          format,
        },
      ),
      'Read Amount as number, as 1.234,5',
    );
  });

  it('re-reads a date column under a new pattern from its written text', () => {
    const start = pasted('Day,value\n03/04/2020,1\n05/06/2021,2');
    const dayFirst = { type: 'date', date: 'DD/MM/YYYY' } as const;
    const monthFirst = { type: 'date', date: 'MM/DD/YYYY' } as const;
    const read = withColumn(
      start,
      'Day',
      ['2020-04-03', '2021-06-05'],
      { type: 'date' },
      {
        importedAs: 'Day',
        format: dayFirst,
      },
    );
    expectEdit(
      start,
      { name: 'data.setColumnType', input: { column: 'Day', type: 'date', format: dayFirst } },
      read,
      'Read Day as date, as DD/MM/YYYY',
    );
    expectEdit(
      read,
      { name: 'data.setColumnType', input: { column: 'Day', type: 'date', format: monthFirst } },
      withColumn(
        read,
        'Day',
        ['2020-03-04', '2021-05-06'],
        { type: 'date' },
        {
          importedAs: 'Day',
          format: monthFirst,
        },
      ),
      'Read Day as date, as MM/DD/YYYY',
    );
  });

  it('refuses with the cell sentence for the first value that does not read', () => {
    const start = pasted('State,Rate\nAlabama,3.1\nAlaska,8.1*\nArizona,4.0');
    expect(
      run(start, 'data.setColumnType', {
        column: 'Rate',
        type: 'number',
        format: { type: 'number', number: PLAIN_NUMBER },
      }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: '“8.1*” is not a number in Rate. Correct the value or read Rate as text.',
    });
  });

  it('leaves the values that do not read empty when asked, and says how many', () => {
    const start = pasted('State,Rate\nAlabama,3.1\nAlaska,8.1*\nArizona,4.0');
    const format = { type: 'number', number: PLAIN_NUMBER } as const;
    expectEdit(
      start,
      {
        name: 'data.setColumnType',
        input: { column: 'Rate', type: 'number', format, unreadable: 'empty' },
      },
      withColumn(start, 'Rate', [3.1, null, 4], { type: 'number' }, { importedAs: 'Rate', format }),
      'Read Rate as number and leave 1 value empty',
    );
  });

  it('drops the percent representation for text and sets it again for a percent format', () => {
    const start = pasted('region,Share\nNorth,12%\nSouth,5%');
    const percent = start.columns?.Share?.format;
    expect(start.sourceFields?.Share).toEqual({ type: 'number', representation: 'percent' });
    const text = { type: 'text' } as const;
    const textual = withColumn(start, 'Share', ['12%', '5%'], text, {
      importedAs: 'Share',
      format: text,
    });
    expectEdit(
      start,
      { name: 'data.setColumnType', input: { column: 'Share', type: 'text', format: text } },
      textual,
      'Read Share as text',
    );
    expectEdit(
      textual,
      { name: 'data.setColumnType', input: { column: 'Share', type: 'number', format: percent } },
      start,
      'Read Share as number, as 1234.5%',
    );
  });

  it.each([
    [{ column: 'Rate', type: 'number', format: { type: 'date', date: 'YYYY' } }, 'format'],
    [{ column: 'Rate', type: 'number', format: { type: 'number', number: {} } }, 'format'],
    [{ column: 'Rate', type: 'number', unreadable: 'skip' }, 'unreadable'],
  ])('refuses the malformed input %j', (input, field) => {
    expectBadInput(pasted('State,Rate\nAlabama,3.1'), 'data.setColumnType', input, field);
  });
});
