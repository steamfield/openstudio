/** Column targeting and labels, plus refusals for inputs the renderer cannot use. */
import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { ratesTable } from '../../test/fixtures/phase-3-projects';
import { countriesProject } from '../../test/table-fixtures';
import { newProject, updateSpec } from '../project';
import type { SupportedSpec } from '../spec-kind';
import type { OperationName } from './types';

const mapSample = referencePatterns.find(({ id }) => id === 'map')?.spec;
if (!mapSample || !('type' in mapSample) || mapSample.type !== 'map')
  throw new Error('Expected a map sample.');

const map: GeoMapSpec = {
  ...mapSample,
  data: mapSample.data.map((row) => ({ ...row, Place: row.id, Rate: Number(row.gdp) / 1000 })),
};

const table = ratesTable;

const rate = table.columns[1];

const color = map.encoding.color!;

const ref = 'column:Rate';

function withRate(column: TableSpec['columns'][number]): TableSpec {
  return { ...table, columns: [table.columns[0], column] };
}

function withColor(next: typeof color): GeoMapSpec {
  return { ...map, encoding: { ...map.encoding, color: next } };
}

interface RefineCase {
  name: OperationName;
  label: string;
  input: Record<string, unknown>;
  invalid: [field: string, value: unknown];
  start: SupportedSpec;
  expected: () => SupportedSpec;
}

const cases: RefineCase[] = [
  {
    name: 'table.setSearch',
    label: 'Show table search',
    start: table,
    input: { search: true },
    invalid: ['search', 'yes'],
    expected: () => ({ ...table, search: true }),
  },
  {
    name: 'table.setRowsPerPage',
    label: 'Show 5 rows per page',
    start: table,
    input: { rowsPerPage: 5 },
    invalid: ['rowsPerPage', 'many'],
    expected: () => ({ ...table, pagination: { pageSize: 5 } }),
  },
  {
    name: 'table.setPhoneLayout',
    label: 'Show table rows as cards on phones',
    start: table,
    input: { layout: 'cards' },
    invalid: ['layout', 'grid'],
    expected: () => ({ ...table, mobileLayout: 'cards' }),
  },
  {
    name: 'tableColumn.setHeading',
    label: 'Set the Rate column heading to “Change”',
    start: table,
    input: { ref, heading: 'Change' },
    invalid: ['heading', 7],
    expected: () => withRate({ ...rate, label: 'Change' }),
  },
  {
    name: 'tableColumn.setPriority',
    label: 'Set the Rate column priority to essential',
    start: table,
    input: { ref, priority: 1 },
    invalid: ['priority', 4],
    expected: () => withRate({ ...rate, priority: 1 }),
  },
  {
    name: 'tableColumn.setSortable',
    label: 'Allow sorting by Rate',
    start: table,
    input: { ref, sortable: true },
    invalid: ['sortable', 'yes'],
    expected: () => withRate({ ...rate, sortable: true }),
  },
  {
    name: 'tableColumn.setFormat',
    label: 'Set the Rate column format to “.1%”',
    start: table,
    input: { ref, format: '.1%' },
    invalid: ['format', 7],
    expected: () => withRate({ ...rate, format: '.1%' }),
  },
  {
    name: 'tableColumn.setCellVisualization',
    label: 'Show the Rate column as inline bars',
    start: table,
    input: { ref, visualization: 'bar' },
    invalid: ['visualization', 'pie'],
    expected: () => withRate({ ...rate, bar: {} }),
  },
  {
    name: 'tableColumn.moveEarlier',
    label: 'Move the Rate column earlier',
    start: table,
    input: { ref },
    invalid: ['ref', 7],
    expected: () => ({ ...table, columns: [table.columns[1], table.columns[0]] }),
  },
  {
    name: 'map.setPlaceIdentifier',
    label: 'Match map places by Place',
    start: map,
    input: { field: 'Place' },
    invalid: ['field', 7],
    expected: () => ({
      ...map,
      encoding: { ...map.encoding, key: { field: 'Place', type: 'nominal' } },
    }),
  },
  {
    name: 'map.setFeatureIdentifier',
    label: 'Match map features by name',
    start: map,
    input: { idField: '  name  ' },
    invalid: ['idField', 7],
    expected: () => ({ ...map, geo: { ...map.geo, idField: 'name' } }),
  },
  {
    name: 'map.setMeasure',
    label: 'Set the map measure to Rate',
    start: map,
    input: { field: 'Rate' },
    invalid: ['field', 7],
    // The sample's scale has no type, which OpenChart classes in five equal ranges, so the new
    // measure keeps five equal ranges, cut from its own values.
    expected: () =>
      withColor({
        field: 'Rate',
        type: 'quantitative',
        scale: {
          type: 'threshold',
          domain: [21.2028, 40.9006, 60.5984, 80.2962],
          range: ['#deebf7', '#bcd7ec', '#85bcdc', '#408dc3', '#08519c'],
        },
      }),
  },
  {
    name: 'map.setFormat',
    label: 'Set the map number format to “.1f”',
    start: map,
    input: { format: '.1f' },
    invalid: ['format', false],
    expected: () => withColor({ ...color, format: '.1f' }),
  },
  {
    name: 'map.setPalette',
    label: 'Set the map palette to Greens',
    start: map,
    input: { scheme: 'green' },
    invalid: ['scheme', 7],
    // The sample names no scale type, so OpenChart classes it; the palette change names only the
    // scheme, which leaves the engine's classes as they were.
    expected: () => withColor({ ...color, scale: { ...color.scale, scheme: 'green' } }),
  },
  {
    name: 'map.setZoom',
    label: 'Let readers zoom the map',
    start: map,
    input: { zoom: true },
    invalid: ['zoom', 'yes'],
    expected: () => ({ ...map, geo: { ...map.geo, zoom: true } }),
  },
];

const tableRefused = newProject(ratesTable);

const changeRate = { key: 'Rate', label: 'Change rate', sortable: false };

const repeatedRateTable = {
  ...ratesTable,
  columns: [...ratesTable.columns, changeRate],
};

const repeatedRate = newProject(repeatedRateTable);

const mapRefused = newProject(mapSample);

const rateRefused = 'column:Rate';

describe('table and map Refine operations', () => {
  it('refuses a repeated percent type on a numeric table column', () => {
    expect(run(newProject(table), 'tableColumn.setFormat', { ref, format: '.1%%' })).toEqual({
      ok: false,
      reason: 'input',
      message: '“format” cannot use “.1%%”. Choose a number format or use Automatic.',
    });
  });

  it.each(cases)('$label and preserves the rest of the design', ({
    name,
    input,
    start,
    expected,
    label,
  }) => {
    const project = newProject(start);
    expectEdit(project, { name, input }, updateSpec(project, expected()), label);
  });

  it.each(cases)('$name refuses malformed input', ({
    name,
    input,
    start,
    invalid: [field, value],
  }) => {
    expectBadInput(newProject(start), name, { ...input, [field]: value }, field);
  });

  it('leaves the first column in place when asked to move it earlier', () => {
    const project = newProject(table);
    expect(run(project, 'tableColumn.moveEarlier', { ref: 'column:Year' })).toMatchObject({
      ok: true,
      project,
    });
  });

  it('refuses a number format on a date column as input, naming the format', () => {
    expect(
      run(countriesProject(), 'tableColumn.setFormat', { ref: 'column:joined', format: ',.0f' }),
    ).toEqual({
      ok: false,
      reason: 'input',
      message: '“format” cannot use “,.0f” for dates. Choose a date format or use Automatic.',
    });
  });

  it('leaves the feature identifier alone when the new one is blank', () => {
    const project = newProject(map);
    const result = run(project, 'map.setFeatureIdentifier', { idField: '  ' });
    if (!result.ok) throw new Error(result.message);
    expect(result.project).toEqual(project);
  });
});

it('refuses a field reference that could change either of two columns', () => {
  expect(
    run(repeatedRate, 'tableColumn.setHeading', { ref: rateRefused, heading: 'Change' }),
  ).toEqual({
    ok: false,
    reason: 'refused',
    message: 'The Rate field is shown in 2 columns. Choose which one.',
  });
});

it('refuses to move a column when the supplied index points to a different field', () => {
  expect(
    run(tableRefused, 'tableColumn.moveEarlier', { ref: rateRefused, columnIndex: 0 }),
  ).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Column 1 does not show Rate. Choose a column for Rate.',
  });
});

it('names the displayed column in the sorting undo label', () => {
  expectEdit(
    repeatedRate,
    {
      name: 'tableColumn.setSortable',
      input: { ref: rateRefused, columnIndex: 2, sortable: true },
    },
    updateSpec(repeatedRate, {
      ...repeatedRateTable,
      columns: [...ratesTable.columns, { ...changeRate, sortable: true }],
    }),
    'Allow sorting by Change rate',
  );
});

it('uses the previous heading in the heading undo label', () => {
  expectEdit(
    repeatedRate,
    {
      name: 'tableColumn.setHeading',
      input: { ref: rateRefused, columnIndex: 2, heading: 'Rate change' },
    },
    updateSpec(repeatedRate, {
      ...repeatedRateTable,
      columns: [...ratesTable.columns, { ...changeRate, label: 'Rate change' }],
    }),
    'Set the Change rate column heading to “Rate change”',
  );
});

it('uses the moved column heading in the move undo label', () => {
  expectEdit(
    repeatedRate,
    { name: 'tableColumn.moveEarlier', input: { ref: rateRefused, columnIndex: 2 } },
    updateSpec(repeatedRate, {
      ...repeatedRateTable,
      columns: [ratesTable.columns[0], changeRate, ratesTable.columns[1]],
    }),
    'Move the Change rate column earlier',
  );
});

it('refuses an inherited property as a map palette', () => {
  expectBadInput(mapRefused, 'map.setPalette', { scheme: 'constructor' }, 'scheme');
});

it('refuses a table format the number renderer cannot use', () => {
  expectBadInput(
    tableRefused,
    'tableColumn.setFormat',
    { ref: rateRefused, format: '!!!' },
    'format',
  );
});

it('refuses a map format the number renderer cannot use', () => {
  expectBadInput(mapRefused, 'map.setFormat', { format: '!!!' }, 'format');
});
