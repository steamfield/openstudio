/** Projects used by the hand-editable destination suites. */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import {
  type BundledGeographyId,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from '@openstudio/core/geography/types';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall, OperationName } from '@openstudio/core/operations/types';
import { newProject, prepareProject, type StudioProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { CITY_DETAILS } from '@openstudio/core/test/fixtures/symbol-map-tables';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { dataTable, tableSpec } from '@openstudio/core/test/generate/tables-custom';

const seedTypes: Partial<
  Record<
    OperationName,
    'bar' | 'line' | 'single' | 'point' | 'grouped-bar' | 'range' | 'column' | 'pie'
  >
> = {
  'chartType.choose': 'column',
  'chartType.applyFirstSuggestion': 'column',
  'axis.swap': 'point',
  'sorting.setOrder': 'column',
  'colors.setByValue': 'bar',
  'colors.setHighlightColor': 'bar',
  'colors.setSeriesColor': 'line',
  'colors.setPalette': 'line',
  'colors.setSingleColor': 'bar',
  'colors.setHighlight': 'line',
  'labels.setHighlightedOnly': 'bar',
  'labels.setDataLabels': 'bar',
  'labels.setFormat': 'pie',
  'labels.setPlacement': 'bar',
  'bars.setSpacing': 'bar',
  'mark.setStack': 'grouped-bar',
  'lines.setWidth': 'single',
  'axis.setTickCount': 'point',
  'axis.setIntervalEndpoint': 'range',
};

// Legacy maps intentionally omit geography so these changes exercise LegacyMapRefine.
function mapSeed(): StudioProject {
  const spec = referencePatterns.find(({ id }) => id === 'map')?.spec;
  if (!spec || !('type' in spec) || spec.type !== 'map') throw new Error('Missing map sample.');
  return newProject({
    ...structuredClone(spec),
    data: [
      { Country: 'USA', Code: '840', Population: 100, GDP: 20 },
      { Country: 'CAN', Code: '124', Population: 50, GDP: 40 },
    ],
    encoding: {
      key: { field: 'Code', type: 'nominal' },
      color: { field: 'GDP', type: 'quantitative' },
    },
  });
}

const RATE_ROWS = [
  { Year: '2023-01-01', Rate: 0.2, Revenue: 20, Region: 'North', Company: 'Acme' },
  { Year: '2024-01-01', Rate: 0.3, Revenue: 30, Region: 'South', Company: 'Acme' },
  { Year: '2025-01-01', Rate: 0.4, Revenue: 40, Region: 'North', Company: 'Beta' },
];

/**
 * Choropleth seeds as a saved file holds them, with placeholder boundaries the editor attaches on
 * open, so each accepted example has a visible before and after: a world map of states for
 * `map.setGeography`, states matched by their code for `map.setMatchColumns`, an unmatched
 * "Washington DC" for `map.assignRegion`, a matched Puerto Rico for `map.ignorePlace`, and
 * states on a diverging palette drawn continuous for `map.setColorScale`, so its steps and
 * midpoint both change what the Color section shows, and a plain states map for `map.setTooltip`
 * and `map.setKeys`, whose default tooltip and shown legend both change.
 */
/** The color scale a seed's map starts from, as a saved file holds it. */
type ColorScaleSeed = NonNullable<NonNullable<GeoMapSpec['encoding']['color']>['scale']>;

const CHOROPLETH_SEEDS: Partial<
  Record<
    OperationName,
    { set: BundledGeographyId; column: string; rows: DataRow[]; scale?: ColorScaleSeed }
  >
> = {
  'map.setGeography': {
    set: 'world-countries',
    column: 'State',
    rows: [
      { State: 'Texas', Rate: 4.2 },
      { State: 'Ohio', Rate: 3.1 },
    ],
  },
  'map.setMatchColumns': {
    set: 'us-states',
    column: 'Code',
    rows: [
      { Code: 'TX', State: 'Texas', Rate: 4.2 },
      { Code: 'OH', State: 'Ohio', Rate: 3.1 },
    ],
  },
  'map.assignRegion': {
    set: 'us-states',
    column: 'State',
    rows: [
      { State: 'Texas', Rate: 4.2 },
      { State: 'Ohio', Rate: 3.1 },
      { State: 'Washington DC', Rate: 5.5 },
    ],
  },
  'map.ignorePlace': {
    set: 'us-states',
    column: 'State',
    rows: [
      { State: 'Texas', Rate: 4.2 },
      { State: 'Puerto Rico', Rate: 6.1 },
    ],
  },
  'map.setTooltip': {
    set: 'us-states',
    column: 'State',
    rows: [
      { State: 'Texas', Rate: 4.2 },
      { State: 'Ohio', Rate: 3.1 },
    ],
  },
  'map.setKeys': {
    set: 'us-states',
    column: 'State',
    rows: [
      { State: 'Texas', Rate: 4.2 },
      { State: 'Ohio', Rate: 3.1 },
    ],
  },
  'map.setColorScale': {
    set: 'us-states',
    column: 'State',
    rows: [
      { State: 'Texas', Rate: 4.1 },
      { State: 'Ohio', Rate: 4.6 },
      { State: 'Utah', Rate: 2.9 },
      { State: 'Iowa', Rate: 3.3 },
      { State: 'Maine', Rate: 3.8 },
    ],
    scale: { scheme: 'redBlue' },
  },
};

function choroplethSeed(operation: OperationName): StudioProject | undefined {
  const seeded = CHOROPLETH_SEEDS[operation];
  if (!seeded) return undefined;
  // Authored saved-map matching (including unmatched places) must survive before boundaries attach.
  const spec: GeoMapSpec = {
    type: 'map',
    data: seeded.rows,
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: {
        field: 'Rate',
        type: 'quantitative',
        ...(seeded.scale && { scale: seeded.scale }),
      },
    },
  };
  return {
    ...newProject(spec),
    geography: { source: { kind: 'bundled', id: seeded.set }, match: { columns: [seeded.column] } },
  };
}

function dataSeed(operation: OperationName): StudioProject {
  const project = newProject(
    tableSpec(
      [
        { Year: '2023', Rate: 10, Region: 'North', A: 1, B: 2, Total: 3, 'Internal note': 'one' },
        { Year: '2024', Rate: 20, Region: 'South', A: 4, B: 5, Total: 9, 'Internal note': 'two' },
      ],
      { columns: [{ key: 'Year' }, { key: 'Rate' }] },
    ),
  );
  const filterId = 'b28a11c1-eae5-41bc-a17a-a3be245b6011';
  const removeId = '9eb872f3-0855-40af-a1ef-ddf5aa8c5c8b';
  const filter: RecipeStep = {
    id: filterId,
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [{ column: 'Region', op: 'equals', value: 'North' }],
  };
  if (operation === 'recipe.clearFilter') return prepareProject(project, [filter]);
  if (operation === 'recipe.removeStep')
    return prepareProject(project, [{ ...filter, id: removeId }]);
  if (operation === 'recipe.moveStep')
    return prepareProject(project, [
      {
        id: 'sort',
        owner: 'data',
        kind: 'sort',
        by: [{ column: 'Rate', direction: 'descending' }],
      },
      filter,
    ]);
  const call: OperationCall | null =
    operation === 'data.setColumnType'
      ? { name: 'data.setColumnType', input: { column: 'Rate', type: 'text' } }
      : operation === 'data.clearFilter'
        ? { name: 'data.setFilter', input: { column: 'Region', value: 'North' } }
        : operation === 'data.clearSummary'
          ? { name: 'data.setSummary', input: { groupby: ['Region'], field: 'Rate', op: 'mean' } }
          : null;
  if (!call) return project;
  const result = applyOperation(project, call, { now: () => 0, newId: () => 'seed' });
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

function multipleValuesSeed(): StudioProject {
  return chartProject('line', {
    refine: 0,
    table: dataTable(
      [
        { year: '2023-01-01', revenue: 20, Rate: 10, Total: 15 },
        { year: '2024-01-01', revenue: 30, Rate: 20, Total: 25 },
      ],
      { roles: { labels: ['year'], values: ['revenue'] } },
    ),
  });
}

function noteSeed(operation: OperationName): StudioProject {
  const project = chartProject('line', {
    refine: 0,
    table: dataTable(RATE_ROWS, {
      roles: { labels: ['Year'], values: ['Rate'], groupBy: ['Company'] },
    }),
  });
  if (operation !== 'annotation.remove' && operation !== 'annotation.update') return project;
  const outcome = applyOperation(
    project,
    {
      name: 'annotation.add',
      input: { draft: { kind: 'text', axis: 'x', x: '2023', y: '10', text: 'Old note' } },
    },
    { now: () => 0, newId: () => 'note-1' },
  );
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.project;
}

const SETUP_CALLS: Partial<Record<OperationName, OperationCall>> = {
  'colors.setHighlightColor': { name: 'colors.setHighlight', input: { values: ['Acme'] } },
  'labels.setHighlightedOnly': { name: 'colors.setHighlight', input: { values: ['Acme'] } },
  'labels.setDataLabels': { name: 'labels.setDataLabels', input: { choice: 'none' } },
  'text.setSourceLink': { name: 'text.set', input: { key: 'source', text: 'Example source' } },
  'theme.setDarkMode': { name: 'theme.setDarkMode', input: { mode: 'force' } },
  'lines.setPoints': { name: 'lines.setPoints', input: { choice: 'all' } },
};

/** Builds a project where the accepted example produces an observable transition. */
export function seed(operation: OperationName): StudioProject {
  if (operation === 'sequence.set') return monthlyRates();
  if (operation === 'sequence.edit' || operation === 'sequence.remove')
    return { ...monthlyRates(), sequence: springSequence() };
  const type = seedTypes[operation] ?? 'line';
  const lineRows = [
    {
      year: '2023-01-01',
      company: 'Acme',
      revenue: 20,
      region: 'North',
      Region: 'North',
      Year: '2023-01-01',
    },
    {
      year: '2023-01-01',
      company: 'Other',
      revenue: 30,
      region: 'South',
      Region: 'South',
      Year: '2023-01-01',
    },
    {
      year: '2024-01-01',
      company: 'Acme',
      revenue: 25,
      region: 'North',
      Region: 'North',
      Year: '2024-01-01',
    },
    {
      year: '2024-01-01',
      company: 'Other',
      revenue: 35,
      region: 'South',
      Region: 'South',
      Year: '2024-01-01',
    },
  ];
  const columnRows = [
    { company: 'Other', region: 'North', revenue: 20, profit: 5 },
    { company: 'Acme', region: 'South', revenue: 30, profit: 8 },
  ];
  const rangeRows = [
    { company: 'Acme', region: 'North', revenue: 20, profit: 25, Upper: 30 },
    { company: 'Other', region: 'South', revenue: 30, profit: 35, Upper: 40 },
  ];
  const categoryRows = [
    { company: 'Acme', region: 'North', revenue: 20, profit: 5 },
    { company: 'Beta', region: 'South', revenue: 30, profit: 8 },
    { company: 'Core', region: 'North', revenue: 40, profit: 12 },
  ];
  let project: StudioProject;
  switch (operation.split('.')[0]) {
    case 'annotation':
    case 'tooltip':
      project = noteSeed(operation);
      break;
    case 'data':
    case 'recipe':
      project = dataSeed(operation);
      break;
    case 'map':
      // A symbol map placed by coordinates, whose State column lets `{ place: 'regions' }` match.
      if (operation === 'map.setSymbols')
        project = chartProject('symbolMap', {
          geography: 'us-states',
          refine: 0,
          table: dataTable(CITY_DETAILS),
        });
      else project = choroplethSeed(operation) ?? mapSeed();
      break;
    case 'table':
    case 'tableColumn':
      project = newProject(
        tableSpec(RATE_ROWS, {
          columns:
            operation === 'table.showColumn'
              ? [{ key: 'Year' }]
              : [{ key: 'Year' }, { key: 'Rate', sortable: false }],
          search: false,
        }),
      );
      break;
    default:
      if (operation === 'columns.set') project = multipleValuesSeed();
      else {
        const isLine = type === 'line' || type === 'single' || type === 'grouped-bar';
        const rows = isLine
          ? lineRows
          : type === 'range'
            ? rangeRows
            : type === 'column'
              ? columnRows
              : categoryRows;
        const roles =
          type === 'point'
            ? { x: ['revenue'], y: ['profit'], groupBy: ['region'] }
            : type === 'range'
              ? { labels: ['company'], values: ['revenue'], end: ['profit'] }
              : isLine
                ? {
                    labels: ['year'],
                    values: ['revenue'],
                    ...(type !== 'single' && { groupBy: ['company'] }),
                  }
                : { labels: ['company'], values: ['revenue'] };
        project = chartProject(type === 'single' ? 'line' : type, {
          refine: 0,
          table: dataTable(
            type === 'single' ? rows.filter((row) => row.company === 'Acme') : rows,
            { roles },
          ),
        });
      }
  }
  // An authored image makes turning Logo off an observable change.
  if (operation === 'layout.setLogo')
    project = {
      ...project,
      spec: {
        ...project.spec,
        theme: {
          ...project.spec.theme,
          logo: {
            src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
            height: 16,
          },
        },
      },
    };
  const setup = SETUP_CALLS[operation];
  if (setup) {
    const outcome = applyOperation(project, setup, { now: () => 0, newId: () => 'seed' });
    if (!outcome.ok) throw new Error(outcome.message);
    project = outcome.project;
  }
  return project;
}
