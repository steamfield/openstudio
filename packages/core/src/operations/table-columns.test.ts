/** Column alignment and width operations: labels, removal of automatic values, input errors and targeting. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { dataTable } from '../../test/generate/tables-custom';
import { newProject, type StudioProject, updateSpec } from '../project';
import type { OperationName } from './types';

const ticker = { key: 'ticker', label: 'Ticker' };
const price = { key: 'price', label: 'Price', format: '$,.2f' };
// Keep these authored columns and their settings when reading the table.
const table: TableSpec = {
  type: 'table',
  data: dataTable([
    { ticker: 'AAPL', price: 189.84 },
    { ticker: 'MSFT', price: 378.91 },
  ]).rows,
  columns: [ticker, price],
};
const project = newProject(table);
const ref = 'column:ticker';

function withTicker(column: TableSpec['columns'][number]): TableSpec {
  return { ...table, columns: [column, price] };
}

function projectWith(column: TableSpec['columns'][number]): StudioProject {
  return newProject(withTicker(column));
}

function tickerColumnOf(result: ReturnType<typeof run>): TableSpec['columns'][number] {
  if (!result.ok) throw new Error(result.message);
  const spec = result.project.spec as TableSpec;
  return spec.columns[0];
}

describe('tableColumn.setAlign', () => {
  it('aligns the column and names it in the undo label', () => {
    expectEdit(
      project,
      { name: 'tableColumn.setAlign', input: { ref, align: 'center' } },
      updateSpec(project, withTicker({ ...ticker, align: 'center' })),
      'Align the Ticker column center',
    );
  });

  it.each(['left', 'right'] as const)('accepts %s', (align) => {
    expectEdit(
      project,
      { name: 'tableColumn.setAlign', input: { ref, align } },
      updateSpec(project, withTicker({ ...ticker, align })),
      `Align the Ticker column ${align}`,
    );
  });

  it('removes the align key for automatic', () => {
    const centered = projectWith({ ...ticker, align: 'center' });
    const result = run(centered, 'tableColumn.setAlign', { ref, align: 'auto' });
    expectEdit(
      centered,
      { name: 'tableColumn.setAlign', input: { ref, align: 'auto' } },
      updateSpec(centered, withTicker(ticker)),
      'Use the automatic alignment for the Ticker column',
    );
    expect(Object.hasOwn(tickerColumnOf(result), 'align')).toBe(false);
  });

  it('records nothing when the alignment is already set', () => {
    const centered = projectWith({ ...ticker, align: 'center' });
    expect(run(centered, 'tableColumn.setAlign', { ref, align: 'center' })).toMatchObject({
      ok: true,
      project: centered,
    });
  });

  it('records nothing when automatic is chosen and none is set', () => {
    expect(run(project, 'tableColumn.setAlign', { ref, align: 'auto' })).toMatchObject({
      ok: true,
      project,
    });
  });

  it('names align when it is not one of the choices', () => {
    const result = run(project, 'tableColumn.setAlign', { ref, align: 'justify' });
    expect(result).toMatchObject({ ok: false, reason: 'input' });
    expect(result.ok === false && result.message).toContain('align');
  });
});

describe('tableColumn.setWidth', () => {
  it('writes the width in pixels and names it in the undo label', () => {
    expectEdit(
      project,
      { name: 'tableColumn.setWidth', input: { ref, width: 120 } },
      updateSpec(project, withTicker({ ...ticker, width: '120px' })),
      'Set the Ticker column width to 120 px',
    );
  });

  it.each([
    [60, '60px'],
    [800, '800px'],
  ])('accepts the limit %i as %s', (width, written) => {
    const result = run(project, 'tableColumn.setWidth', { ref, width });
    expect(tickerColumnOf(result).width).toBe(written);
  });

  it('removes the width key for null', () => {
    const wide = projectWith({ ...ticker, width: '120px' });
    const result = run(wide, 'tableColumn.setWidth', { ref, width: null });
    expectEdit(
      wide,
      { name: 'tableColumn.setWidth', input: { ref, width: null } },
      updateSpec(wide, withTicker(ticker)),
      'Use the automatic width for the Ticker column',
    );
    expect(Object.hasOwn(tickerColumnOf(result), 'width')).toBe(false);
  });

  it('records nothing when the width is already set', () => {
    const wide = projectWith({ ...ticker, width: '120px' });
    expect(run(wide, 'tableColumn.setWidth', { ref, width: 120 })).toMatchObject({
      ok: true,
      project: wide,
    });
  });

  it('records nothing when the width is cleared and none is set', () => {
    expect(run(project, 'tableColumn.setWidth', { ref, width: null })).toMatchObject({
      ok: true,
      project,
    });
  });

  it.each([
    ['one below the minimum', 59],
    ['one above the maximum', 801],
    ['a fraction', 12.5],
    ['text', '120'],
  ])('refuses %s with the width error', (_name, width) => {
    expect(run(project, 'tableColumn.setWidth', { ref, width })).toEqual({
      ok: false,
      reason: 'input',
      message: '“width” must be a whole number from 60 to 800, or empty for automatic.',
    });
  });
});

const layoutCases: [OperationName, Record<string, unknown>][] = [
  ['tableColumn.setAlign', { align: 'right' }],
  ['tableColumn.setWidth', { width: 100 }],
];

describe('column targets', () => {
  const repeated = newProject({
    ...table,
    columns: [ticker, price, { key: 'price', label: 'Change' }],
  });

  it.each(layoutCases)('%s refuses a field shown in two columns', (name, input) => {
    expect(run(repeated, name, { ref: 'column:price', ...input })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'The price field is shown in 2 columns. Choose which one.',
    });
  });

  it.each(layoutCases)('%s refuses an index that points at a different field', (name, input) => {
    expect(run(project, name, { ref: 'column:price', columnIndex: 0, ...input })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Column 1 does not show price. Choose a column for price.',
    });
  });

  it('names the second column by its own heading when the index picks it', () => {
    expectEdit(
      repeated,
      {
        name: 'tableColumn.setAlign',
        input: { ref: 'column:price', columnIndex: 2, align: 'left' },
      },
      updateSpec(repeated, {
        ...table,
        columns: [ticker, price, { key: 'price', label: 'Change', align: 'left' }],
      }),
      'Align the Change column left',
    );
  });

  it('refuses a field the table does not show', () => {
    expect(run(project, 'tableColumn.setWidth', { ref: 'column:revenue', width: 100 })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'There is no revenue column in this table.',
    });
  });
});
