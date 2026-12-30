/** Every setting of a project, filed under the part an author would name. */
import type { TableSpec } from '@opendata-ai/openchart-core';
import type { StudioProject } from '../project';
import type { ColumnMeta } from '../project-format/types';
import { isColumnsStack } from '../recipe/order';
import { chartOf, mapOf, tableOf } from '../spec-kind';
import { chartSettings } from './chart-settings';
import { DOCUMENT_KEYS, documentSettings } from './document-settings';
import { mapSettings } from './map-settings';
import { noteSettings } from './notes';
import { type KeyOf, type KeyPart, type Setting, settingsByKey } from './settings';

const PROJECT_KEYS = {
  // The envelope: which build wrote the file, and in which format.
  format: 'follows',
  version: 'follows',
  writtenBy: 'follows',
  spec: 'split',
  chartType: 'split',
  source: 'data',
  sourceKey: 'data',
  sourceFields: 'split',
  sourceReading: 'data',
  linkedSource: 'data',
  dataOrigin: 'data',
  tables: 'data',
  // A chart remembers its table's columns, and they are a setting only while it is a table.
  sourceColumns: 'split',
  tableSettings: 'follows',
  refineSettings: 'follows',
  recipe: 'split',
  columns: 'split',
  published: 'publish',
  // `sameTheme` compares the theme.
  theme: 'split',
  geography: 'map',
  sequence: 'sequence',
  story: 'sequence',
  socialLayouts: 'social',
} as const satisfies Record<KeyOf<StudioProject>, KeyPart>;

const TABLE_KEYS = {
  ...DOCUMENT_KEYS,
  type: 'split',
  rowKey: 'follows',
  columns: 'table',
  search: 'table',
  pagination: 'table',
  stickyFirstColumn: 'table',
  density: 'table',
  striped: 'table',
  sort: 'table',
  totalRow: 'table',
  mobileLayout: 'table',
  responsive: 'size',
} as const satisfies Record<KeyOf<TableSpec>, KeyPart>;

const COLUMN_KEYS = {
  format: 'data',
  hidden: 'data',
  importedAs: 'data',
  tableColumn: 'table',
} as const satisfies Record<string, KeyPart> & Partial<Record<keyof ColumnMeta, KeyPart>>;

/**
 * The source's column types. A type kept for a column no row has any more describes nothing, and
 * editing a chart whose recipe names such a column brings it back.
 */
function sourceFieldSetting({ source, sourceFields }: StudioProject): Setting {
  const present = Object.entries(sourceFields ?? {}).filter(
    ([field]) => !source.length || source.some((row) => Object.hasOwn(row, field)),
  );
  return { part: 'data', path: 'project.sourceFields', value: Object.fromEntries(present) };
}

/** Steps without their ids, since the same step added again gets a new one. */
function stepsOf(steps: StudioProject['recipe']): unknown {
  return steps.length ? steps.map(({ id: _id, ...step }) => step) : undefined;
}

/** The stack that several Values write belongs to the columns; every other step is the recipe. */
function recipeSettings({ recipe }: StudioProject): Setting[] {
  return [
    { part: 'columns', path: 'recipe.columns', value: stepsOf(recipe.filter(isColumnsStack)) },
    {
      part: 'recipe',
      path: 'recipe',
      value: stepsOf(recipe.filter((step) => !isColumnsStack(step))),
    },
  ];
}

/**
 * The gallery type. A map's reads as the layer it draws, because `chartType` also turns to the
 * plain `map` when its rows are matched by a column of their own, and the map is no other type.
 */
function typeSetting({ chartType, spec }: StudioProject): Setting {
  const map = mapOf(spec);
  const layer = map?.points ? 'symbols' : 'regions';
  return { part: 'type', path: 'project.chartType', value: map ? layer : chartType };
}

function specSettings({ spec, sourceColumns, geography }: StudioProject): Setting[] {
  const chart = chartOf(spec);
  if (chart) return chartSettings(chart);
  const map = mapOf(spec);
  if (map) return mapSettings(map, geography);
  return [
    ...settingsByKey(tableOf(spec), TABLE_KEYS, 'spec'),
    { part: 'table', path: 'sourceColumns', value: sourceColumns },
  ];
}

/**
 * Every setting of `project` but its theme, which `sameTheme` compares by what it draws.
 * @throws {ProjectFormatError} When an annotation list is malformed.
 */
export function projectSettings(project: StudioProject): Setting[] {
  return [
    ...settingsByKey(project, PROJECT_KEYS, 'project'),
    ...Object.entries(project.columns ?? {}).flatMap(([name, meta]) =>
      settingsByKey(meta, COLUMN_KEYS, `columns.${name}`),
    ),
    sourceFieldSetting(project),
    typeSetting(project),
    ...recipeSettings(project),
    ...documentSettings(project.spec),
    ...specSettings(project),
    ...noteSettings(project.spec),
  ];
}
