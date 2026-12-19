import type { TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { countriesProject, countriesTable } from '../../test/table-fixtures';
import { newProject, updateSpec } from '../project';
import { CELL_VISUALIZATIONS, type CellVisualization, cellVisualization } from '../table/cell-fit';
import { type TableColumn, withCellVisualization } from './refine-table';

/** A column with every feature set and every kept property, so each id must clear and keep them. */
const loaded: TableColumn = {
  key: 'population',
  label: 'Population',
  format: ',.0f',
  align: 'right',
  width: '120px',
  priority: 2,
  sortable: true,
  total: true,
  bar: {},
  heatmap: {},
  delta: true,
  sparkline: {},
  image: {},
  flag: true,
  categoryColors: { Europe: '#123456' },
  autoAssign: true,
};
const kept = {
  key: 'population',
  label: 'Population',
  format: ',.0f',
  align: 'right',
  width: '120px',
  priority: 2,
  sortable: true,
  total: true,
} as const;

const written: Record<CellVisualization, Partial<TableColumn>> = {
  plain: {},
  bar: { bar: {} },
  heatmap: { heatmap: {} },
  delta: { delta: {} },
  sparkline: { sparkline: {} },
  image: { image: {} },
  flag: { flag: true },
  category: { categoryColors: {}, autoAssign: true },
};

/** The countries table with its columns replaced by `columns`. */
function withColumns(...columns: TableColumn[]): TableSpec {
  return { ...countriesTable, columns };
}

/** The countries column labelled `heading`. */
function countriesColumn(heading: string): TableColumn {
  const column = countriesTable.columns.find(({ label }) => label === heading);
  if (!column) throw new Error(`Expected a ${heading} column.`);
  return column;
}

describe('withCellVisualization', () => {
  it.each(CELL_VISUALIZATIONS)('%s writes exactly its own feature and keeps the rest', (id) => {
    expect(withCellVisualization(loaded, id)).toEqual({ ...kept, ...written[id] });
  });

  it('reads a column with both change and sparkline as sparkline, the engine precedence', () => {
    expect(cellVisualization({ key: 'trend', delta: true, sparkline: {} })).toBe('sparkline');
  });

  it('reads each feature back as the id that wrote it', () => {
    for (const id of CELL_VISUALIZATIONS)
      expect(cellVisualization(withCellVisualization({ key: 'v' }, id))).toBe(id);
  });
});

describe('tableColumn.setCellVisualization', () => {
  const labels: [CellVisualization, string, string][] = [
    ['plain', 'Country', 'Show the Country column as text'],
    ['bar', 'Population', 'Show the Population column as inline bars'],
    ['heatmap', 'Population', 'Show the Population column as a heatmap'],
    ['delta', 'Change', 'Show the Change column as change chips'],
    ['sparkline', 'Trend', 'Show the Trend column as sparklines'],
    ['image', 'Logo', 'Show the Logo column as images'],
    ['flag', 'Code', 'Show the Code column as flags'],
    ['category', 'Region', 'Show the Region column as colored categories'],
  ];

  it.each(labels)(
    '%s on a column that fits writes it and is labelled for the heading',
    (id, heading, label) => {
      const project = countriesProject();
      const column = countriesColumn(heading);
      const columns = countriesTable.columns.map((each) =>
        each === column ? { ...each, ...written[id] } : each,
      );
      expectEdit(
        project,
        {
          name: 'tableColumn.setCellVisualization',
          input: { ref: `column:${column.key}`, visualization: id },
        },
        updateSpec(project, { ...countriesTable, columns }),
        label,
      );
    },
  );

  const refusals: [CellVisualization, string, string][] = [
    ['bar', 'Country', 'Bar needs a column of numbers.'],
    ['heatmap', 'Country', 'Heatmap needs a column of numbers.'],
    ['delta', 'Country', 'Change needs a column of numbers.'],
    ['sparkline', 'Population', 'Sparkline needs a column of number lists.'],
    ['image', 'Country', 'Image needs links that start with https://, http:// or data:image/.'],
    ['flag', 'Country', 'Flag needs two-letter country codes, such as FR.'],
    ['category', 'Country', 'Colored category needs 6 or fewer different values.'],
  ];

  it.each(refusals)(
    'refuses %s on %s with the fit reason and leaves the project unchanged',
    (id, heading, reason) => {
      const project = countriesProject();
      const column = countriesColumn(heading);
      const result = run(project, 'tableColumn.setCellVisualization', {
        ref: `column:${column.key}`,
        visualization: id,
      });
      expect(result).toMatchObject({ ok: false, reason: 'refused', message: reason });
      expect(project).toEqual(countriesProject());
    },
  );

  it('never refuses Text, even on an empty column', () => {
    // Keep these authored columns and their settings when reading the table.
    const empty: TableSpec = {
      type: 'table',
      // Pasting these cells would change their types or values.
      data: [{ v: null }, { v: null }],
      columns: [{ key: 'v', label: 'V', bar: {} }],
    };
    const project = newProject(empty);
    const result = run(project, 'tableColumn.setCellVisualization', {
      ref: 'column:v',
      visualization: 'plain',
    });
    expect(result).toMatchObject({ ok: true, label: 'Show the V column as text' });
    expect(result.ok && result.project).toEqual(
      updateSpec(project, { ...empty, columns: [{ key: 'v', label: 'V' }] }),
    );
  });

  it('clears the previous feature when another kind is chosen', () => {
    const start = newProject(
      withColumns(countriesColumn('Country'), { ...countriesColumn('Trend'), delta: true }),
    );
    const result = run(start, 'tableColumn.setCellVisualization', {
      ref: 'column:trend',
      visualization: 'sparkline',
      columnIndex: 1,
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.project).toEqual(
      updateSpec(
        start,
        withColumns(countriesColumn('Country'), {
          key: 'trend',
          label: 'Trend',
          priority: 2,
          sparkline: {},
        }),
      ),
    );
  });

  it.each([
    ['visualization', 'pie'],
    ['visualization', 7],
    ['visualization', undefined],
  ])('rejects %s of %j as an input error naming the field', (field, value) => {
    expectBadInput(
      countriesProject(),
      'tableColumn.setCellVisualization',
      { ref: 'column:country', [field]: value },
      field,
    );
  });
});
