/** Table-wide operations: the cases found in review. */
import type { TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { dataTable } from '../../test/generate/tables-custom';
import { newProject, type StudioProject, updateSpec } from '../project';

// Keep these authored columns and their settings when reading the table.
const table: TableSpec = {
  type: 'table',
  data: dataTable([
    { ticker: 'AAPL', price: 189.84 },
    { ticker: 'MSFT', price: 378.91 },
  ]).rows,
  columns: [
    { key: 'ticker', label: 'Ticker' },
    { key: 'price', label: 'Price' },
  ],
};

const project = newProject(table);

function specOf(result: ReturnType<typeof run>): TableSpec {
  if (!result.ok) throw new Error(result.message);
  return result.project.spec as TableSpec;
}

function projectWith(extra: Partial<TableSpec>): StudioProject {
  return newProject({ ...table, ...extra });
}

// Keep these authored columns and their settings when reading the table.
const twoPriceColumns: TableSpec = {
  type: 'table',
  data: dataTable([
    { ticker: 'AAPL', price: 189.84 },
    { ticker: 'MSFT', price: 378.91 },
  ]).rows,
  columns: [
    { key: 'ticker', label: 'Ticker' },
    { key: 'price', label: 'Price' },
    { key: 'price', label: 'Price again' },
  ],
};

describe('table.setSort', () => {
  it('sorts by a shown field and names it by heading in the undo label', () => {
    expectEdit(
      project,
      { name: 'table.setSort', input: { column: 'price', direction: 'desc' } },
      updateSpec(project, { ...table, sort: { column: 'price', direction: 'desc' } }),
      'Sort the table by Price, descending',
    );
  });

  it('sorts ascending', () => {
    expectEdit(
      project,
      { name: 'table.setSort', input: { column: 'ticker', direction: 'asc' } },
      updateSpec(project, { ...table, sort: { column: 'ticker', direction: 'asc' } }),
      'Sort the table by Ticker, ascending',
    );
  });

  it('removes the sort key for a null column whatever the direction says', () => {
    const sorted = projectWith({ sort: { column: 'price', direction: 'desc' } });
    const input = { column: null, direction: 'asc' };
    expectEdit(
      sorted,
      { name: 'table.setSort', input },
      updateSpec(sorted, table),
      'Show the table in data order',
    );
    expect(Object.hasOwn(specOf(run(sorted, 'table.setSort', input)), 'sort')).toBe(false);
  });

  it('records nothing when the sort is already set', () => {
    const sorted = projectWith({ sort: { column: 'price', direction: 'desc' } });
    expect(run(sorted, 'table.setSort', { column: 'price', direction: 'desc' })).toMatchObject({
      ok: true,
      project: sorted,
    });
  });

  it('records nothing when data order is chosen and no sort is set', () => {
    expect(run(project, 'table.setSort', { column: null, direction: 'desc' })).toMatchObject({
      ok: true,
      project,
    });
  });

  it('refuses a field the table does not show and leaves the table alone', () => {
    expect(run(project, 'table.setSort', { column: 'revenue', direction: 'asc' })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'There is no revenue column in this table.',
    });
  });

  it('names the field a column is not given as', () => {
    expectBadInput(project, 'table.setSort', { column: 7, direction: 'asc' }, 'column');
  });

  it('names direction when it is neither asc nor desc', () => {
    expectBadInput(project, 'table.setSort', { column: 'price', direction: 'up' }, 'direction');
  });
});

describe('table.setStickyFirstColumn', () => {
  it('keeps the first column in view', () => {
    expectEdit(
      project,
      { name: 'table.setStickyFirstColumn', input: { sticky: true } },
      updateSpec(project, { ...table, stickyFirstColumn: true }),
      'Keep the first column in view',
    );
  });

  it('removes the key when unticked', () => {
    const sticky = projectWith({ stickyFirstColumn: true });
    const input = { sticky: false };
    expectEdit(
      sticky,
      { name: 'table.setStickyFirstColumn', input },
      updateSpec(sticky, table),
      'Let the first column scroll away',
    );
    expect(
      Object.hasOwn(specOf(run(sticky, 'table.setStickyFirstColumn', input)), 'stickyFirstColumn'),
    ).toBe(false);
  });

  it('records nothing when it is already off', () => {
    expect(run(project, 'table.setStickyFirstColumn', { sticky: false })).toMatchObject({
      ok: true,
      project,
    });
  });

  it('names sticky when it is not a boolean', () => {
    expectBadInput(project, 'table.setStickyFirstColumn', { sticky: 'yes' }, 'sticky');
  });
});

describe('table.setTotalRow', () => {
  it('shows a totals row', () => {
    expectEdit(
      project,
      { name: 'table.setTotalRow', input: { show: true } },
      updateSpec(project, { ...table, totalRow: true }),
      'Show a totals row',
    );
  });

  it('removes the key when hidden', () => {
    const totals = projectWith({ totalRow: true });
    const input = { show: false };
    expectEdit(
      totals,
      { name: 'table.setTotalRow', input },
      updateSpec(totals, table),
      'Hide the totals row',
    );
    expect(Object.hasOwn(specOf(run(totals, 'table.setTotalRow', input)), 'totalRow')).toBe(false);
  });

  it('records nothing when it is already hidden', () => {
    expect(run(project, 'table.setTotalRow', { show: false })).toMatchObject({
      ok: true,
      project,
    });
  });

  it('names show when it is not a boolean', () => {
    expectBadInput(project, 'table.setTotalRow', { show: 1 }, 'show');
  });
});

it('sorts by a field that two columns show, named by the first heading', () => {
  const project = newProject(twoPriceColumns);
  expectEdit(
    project,
    { name: 'table.setSort', input: { column: 'price', direction: 'desc' } },
    updateSpec(project, { ...twoPriceColumns, sort: { column: 'price', direction: 'desc' } }),
    'Sort the table by Price, descending',
  );
});

it.each([[{ direction: 'asc' }], [{ column: 5, direction: 'asc' }]])(
  'says null means data order when the sort column is missing or not text (%o)',
  (input) => {
    expect(run(newProject(twoPriceColumns), 'table.setSort', input)).toMatchObject({
      ok: false,
      reason: 'input',
      message: '“column” must be a shown column’s field, or null for data order.',
    });
  },
);

describe('choosing totals by shown column', () => {
  it('uses the absolute index when a field appears twice', () => {
    const project = newProject(twoPriceColumns);
    expectEdit(
      project,
      {
        name: 'table.setTotalRow',
        input: { show: true, columns: [{ ref: 'column:price', columnIndex: 2 }] },
      },
      updateSpec(project, {
        ...twoPriceColumns,
        totalRow: true,
        columns: [
          { key: 'ticker', label: 'Ticker', total: false },
          { key: 'price', label: 'Price', total: false },
          { key: 'price', label: 'Price again', total: true },
        ],
      }),
      'Choose columns to total',
    );
  });
  it.each([
    [{ ref: 'column:price' }, 'The price field is shown in 2 columns. Choose which one.'],
    [
      { ref: 'column:price', columnIndex: 0 },
      'Column 1 does not show price. Choose a column for price.',
    ],
    [{ ref: 'column:ticker' }, 'Choose a numeric column shown as a number, bar or heatmap.'],
    [{ ref: 'column:missing' }, 'There is no missing column in this table.'],
  ] as const)('refuses a target the table cannot sum: %j', (target, message) => {
    expect(
      run(newProject(twoPriceColumns), 'table.setTotalRow', { show: true, columns: [target] }),
    ).toEqual({ ok: false, reason: 'refused', message });
  });
  it('rejects the same target named by index and by field', () => {
    expect(
      run(project, 'table.setTotalRow', {
        show: true,
        columns: [{ ref: 'column:price' }, { ref: 'column:price', columnIndex: 1 }],
      }),
    ).toEqual({ ok: false, reason: 'refused', message: 'Choose each column to total only once.' });
  });
  it.each(
    [null, [], 42, 'price', {}, [null], [{ ref: 'column:price', columnIndex: 1.5 }]].map(
      (columns) => ({ columns }),
    ),
  )('rejects an invalid selection %j', ({ columns }) => {
    expectBadInput(project, 'table.setTotalRow', { show: true, columns });
  });
  it('refuses to change the selection while hiding it', () => {
    expectBadInput(project, 'table.setTotalRow', {
      show: false,
      columns: [{ ref: 'column:price' }],
    });
  });
});
