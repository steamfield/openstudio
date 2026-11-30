/** Moving, hiding and showing table columns through the operation registry. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { ratesTable } from '../../test/fixtures/phase-3-projects';
import { newProject, type StudioProject, updateSpec } from '../project';
import type { ColumnFormat } from '../reading/types';

/** The stock sample: Ticker, Company, Price, YTD change (%), Sector and Recent trend. */
function stockTable(): TableSpec {
  const spec = referencePatterns.find(({ id }) => id === 'table')?.spec;
  if (!spec || !('type' in spec) || spec.type !== 'table')
    throw new Error('The stock table sample is missing from the reference patterns.');
  return spec;
}

const stock = stockTable();
const byKey = Object.fromEntries(stock.columns.map((column) => [column.key, column]));
const TEXT: ColumnFormat = { type: 'text' };

/** The stock table with its columns in `order`, by key, and `extra` settings. */
function stockWith(order: string[], extra: Partial<TableSpec> = {}): TableSpec {
  return { ...stock, ...extra, columns: order.map((key) => byKey[key]) };
}

/** The stock project as imported, with the reading Data gave the Sector column. */
function stockProject(spec: TableSpec = stock): StudioProject {
  return { ...newProject(spec), columns: { sector: { format: TEXT, importedAs: 'sector' } } };
}

/** The rates table with a second column for Rate, headed "Change rate". */
const repeatedRate = newProject({
  ...ratesTable,
  columns: [...ratesTable.columns, { key: 'Rate', label: 'Change rate' }],
});

describe('tableColumn.move', () => {
  it('moves Price to position 2 and names it by heading', () => {
    const project = stockProject();
    expectEdit(
      project,
      { name: 'tableColumn.move', input: { ref: 'column:price', to: 1 } },
      updateSpec(project, stockWith(['ticker', 'price', 'name', 'ytdChange', 'sector', 'trend'])),
      'Move the Price column to position 2',
    );
  });

  it('moves the second of two columns for Rate by its index', () => {
    expectEdit(
      repeatedRate,
      { name: 'tableColumn.move', input: { ref: 'column:Rate', columnIndex: 2, to: 0 } },
      updateSpec(repeatedRate, {
        ...ratesTable,
        columns: [{ key: 'Rate', label: 'Change rate' }, { key: 'Year' }, ratesTable.columns[1]],
      }),
      'Move the Change rate column to position 1',
    );
  });

  it('records nothing for a move to the same position', () => {
    const project = stockProject();
    const result = run(project, 'tableColumn.move', { ref: 'column:price', to: 2 });
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.project).toBe(project);
  });

  it('names “to” when it is past the last column', () => {
    expectBadInput(stockProject(), 'tableColumn.move', { ref: 'column:price', to: 6 }, 'to');
  });

  it('refuses a column the table does not show', () => {
    expect(run(stockProject(), 'tableColumn.move', { ref: 'column:revenue', to: 0 })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'There is no revenue column in this table.',
    });
  });
});

describe('tableColumn.hide', () => {
  it('hides Sector and keeps its settings with the column’s reading', () => {
    const project = stockProject();
    expectEdit(
      project,
      { name: 'tableColumn.hide', input: { ref: 'column:sector' } },
      {
        ...updateSpec(project, stockWith(['ticker', 'name', 'price', 'ytdChange', 'trend'])),
        columns: {
          sector: {
            format: TEXT,
            importedAs: 'sector',
            tableColumn: { label: 'Sector', priority: 2 },
          },
        },
      },
      'Hide the Sector column',
    );
  });

  it('hides only the second of two columns for Rate', () => {
    expectEdit(
      repeatedRate,
      { name: 'tableColumn.hide', input: { ref: 'column:Rate', columnIndex: 2 } },
      {
        ...updateSpec(repeatedRate, ratesTable),
        columns: { Rate: { tableColumn: { label: 'Change rate' } } },
      },
      'Hide the Change rate column',
    );
  });

  it('refuses to hide the only column', () => {
    expect(
      run(stockProject(stockWith(['ticker'])), 'tableColumn.hide', { ref: 'column:ticker' }),
    ).toEqual({ ok: false, reason: 'refused', message: 'A table needs at least one column.' });
  });

  it('refuses to hide the default sort column', () => {
    const sorted = stockProject({ ...stock, sort: { column: 'price', direction: 'desc' } });
    expect(run(sorted, 'tableColumn.hide', { ref: 'column:price' })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'The table is sorted by Price. Choose another default sort first.',
    });
  });

  it('refuses a column the table does not show', () => {
    expect(run(stockProject(), 'tableColumn.hide', { ref: 'column:revenue' })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'There is no revenue column in this table.',
    });
  });
});

describe('table.showColumn', () => {
  it('shows a never-configured field last with the composeTable defaults', () => {
    const project = stockProject();
    expectEdit(
      project,
      { name: 'table.showColumn', input: { field: 'flows' } },
      updateSpec(project, {
        ...stock,
        columns: [...stock.columns, { key: 'flows', label: 'flows', sortable: true, priority: 2 }],
      }),
      'Show the flows column',
    );
  });

  it('shows a hidden Sector last with its kept settings and keeps the rest of its metadata', () => {
    const project = stockProject();
    const hidden = run(project, 'tableColumn.hide', { ref: 'column:sector' });
    if (!hidden.ok) throw new Error(hidden.message);
    expectEdit(
      hidden.project,
      { name: 'table.showColumn', input: { field: 'sector' } },
      updateSpec(project, stockWith(['ticker', 'name', 'price', 'ytdChange', 'trend', 'sector'])),
      'Show the Sector column',
    );
  });

  it('refuses a field the data does not have', () => {
    expect(run(stockProject(), 'table.showColumn', { field: 'region' })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'There is no region field in the data.',
    });
  });

  it('refuses a field the table already shows, naming it by heading', () => {
    expect(run(stockProject(), 'table.showColumn', { field: 'sector' })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Sector is already shown.',
    });
  });

  it('names “field” when it is not text', () => {
    expectBadInput(stockProject(), 'table.showColumn', { field: 7 }, 'field');
  });
});
