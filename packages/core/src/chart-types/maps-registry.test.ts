/** The choropleth chart type (RFC 08): its registry entry, `fits`, what `chartType.choose` builds from a table and a loaded geography, and how a map type is derived. */
import { clarity, type DataRow, type GeoMapSpec } from '@opendata-ai/openchart-core';
import { csvFormat } from 'd3-dsv';
import { describe, expect, it } from 'vitest';
import { US_STATES, WORLD_COUNTRIES } from '../../test/fixtures/map-geographies';
import { deriveChartType } from '../chart-type';
import { CompositionError } from '../composition';
import {
  type BundledGeographyId,
  type LoadedGeography,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from '../geography/types';
import { newChartFromText } from '../new-chart';
import { applyOperation } from '../operations/apply';
import { columnInputSpec } from '../operations/columns';
import type { OperationName, OperationResult } from '../operations/types';
import { newProject, type StudioProject } from '../project';
import { chartOf, mapOf } from '../spec-kind';
import { profileColumns } from './assign';
import { choropleth, pastedTablePasted, runPasted, STATE_RATES_PASTED } from './maps.test-support';
import { CHART_TYPES, chartTypeDef, GALLERY_GROUPS } from './registry';
import { suggestChartTypes } from './suggest';
import type { GalleryTypeId } from './types';

const CHOROPLETH = 'choropleth' as GalleryTypeId;

type LoadedSets = Partial<Record<BundledGeographyId, LoadedGeography>>;

const BOTH_SETS: LoadedSets = { 'us-states': US_STATES, 'world-countries': WORLD_COUNTRIES };

/** Applies one operation with the given sets loaded, as the editor does after loading them. */
function run(
  project: StudioProject,
  name: OperationName,
  input: unknown,
  loaded: LoadedSets = BOTH_SETS,
): OperationResult {
  return applyOperation(
    project,
    { name, input },
    { now: () => 0, newId: () => 'id', geography: (id) => loaded[id] },
  );
}

/** The project and label of an operation that applied. */
function applied(result: OperationResult) {
  if (!result.ok) throw new Error(`${result.reason}: ${result.message}`);
  return result;
}

/** A table as the editor's paste makes it from `data` written as CSV, with its row ids. */
function pastedTable(data: DataRow[]): StudioProject {
  return newChartFromText(csvFormat(data));
}

/** What a pasted table's spec carries into any chart built from it. */
const PASTED_SETTINGS = {
  chrome: { title: 'What does your data show?' },
  theme: clarity,
  watermark: true,
};

/** The source rows of `project`, each with its matched region id, in order. */
function keyedRows(project: StudioProject, keys: (string | null)[]): DataRow[] {
  return project.source.map((row, index) => ({ ...row, [REGION_KEY_FIELD]: keys[index] }));
}

/** A project's spec as a map, with the boundaries left out of the comparison. */
function mapWithoutFeatures(project: StudioProject) {
  const map = mapOf(project.spec);
  if (!map) throw new Error(`Expected a map, got ${deriveChartType(project.spec)}`);
  return { ...map, geo: { ...map.geo, features: undefined } };
}

const STATE_RATES: DataRow[] = [
  { State: 'Texas', Rate: 4.2 },
  { State: 'Ohio', Rate: 4.6 },
  { State: 'California', Rate: 5.4 },
  { State: 'Georgia', Rate: 3.5 },
];

const KEYED_STATE_RATES = STATE_RATES.map((row, index) => ({
  ...row,
  [REGION_KEY_FIELD]: ['48', '39', '06', '13'][index],
}));

const CHOOSE_US_STATES = { type: CHOROPLETH, geography: 'us-states' };

describe('Choropleth map in the registry', () => {
  it('is a Tables and maps type with no roles, listed in that gallery group', () => {
    const def = chartTypeDef(CHOROPLETH);
    expect(def).toMatchObject({ id: CHOROPLETH, name: 'Choropleth map', group: 'Tables and maps' });
    expect(def?.roles).toEqual([]);
    expect(CHART_TYPES.filter((type) => type.id === CHOROPLETH)).toHaveLength(1);
    expect(GALLERY_GROUPS.filter((group) => group.types.includes(CHOROPLETH))).toEqual([
      { name: 'Tables and maps', types: ['table', CHOROPLETH, 'symbolMap'] },
    ]);
  });

  it('refuses a profile with fewer than two columns and accepts two', () => {
    const def = chartTypeDef(CHOROPLETH);
    if (!def) throw new Error('Choropleth map is not registered');
    const oneColumn = pastedTable([{ State: 'Texas' }, { State: 'Ohio' }]);
    const twoColumns = pastedTable(STATE_RATES);
    expect(def.fits(profileColumns(columnInputSpec(oneColumn)))).toBe(
      'A map needs a column of places and a column of values.',
    );
    expect(def.fits(profileColumns(columnInputSpec(twoColumns)))).toBeUndefined();
  });
});

describe('chartType.choose with a map type', () => {
  it('builds the map from a State, Rate table and the loaded set, keyed and labeled', () => {
    const table = pastedTable(STATE_RATES);
    const result = applied(run(table, 'chartType.choose', CHOOSE_US_STATES));
    expect(result.label).toBe('Change chart type to Choropleth map');
    expect(mapWithoutFeatures(result.project)).toEqual({
      type: 'map',
      data: keyedRows(table, ['48', '39', '06', '13']),
      fields: {
        State: { type: 'text' },
        Rate: { type: 'number' },
        _rowId: { type: 'text', role: 'identity' },
      },
      geo: { objectKey: 'states', idField: 'id', projection: 'albersUsa' },
      encoding: {
        key: { field: REGION_KEY_FIELD, type: 'nominal' },
        color: { field: 'Rate', type: 'quantitative', scale: { type: 'linear' } },
      },
      ...PASTED_SETTINGS,
    });
    expect(mapOf(result.project.spec)?.geo.features).toEqual(US_STATES.geo.features);
    expect(result.project.geography).toEqual({
      source: { kind: 'bundled', id: 'us-states' },
      match: { columns: ['State'] },
    });
    expect(result.project.chartType).toBe('choropleth');
    expect(result.project.source).toEqual(table.source);
    expect(result.project.sourceFields).toEqual(table.sourceFields);
    expect(result.project.sourceKey).toBe('_rowId');
  });

  it('matches a column of FIPS numbers and colors by the next numeric column', () => {
    const table = pastedTable([
      { FIPS: 48, Rate: 4.2 },
      { FIPS: 39, Rate: 4.6 },
      { FIPS: 6, Rate: 5.4 },
    ]);
    const { project } = applied(run(table, 'chartType.choose', CHOOSE_US_STATES));
    expect(project.geography?.match).toEqual({ columns: ['FIPS'] });
    expect(mapWithoutFeatures(project).encoding.color).toEqual({
      field: 'Rate',
      type: 'quantitative',
      scale: { type: 'linear' },
    });
    expect(mapWithoutFeatures(project).data).toEqual(keyedRows(table, ['48', '39', '06']));
  });

  it('still builds when no column matches the set, with the first text column and null keys', () => {
    const rows = [
      { Name: 'Alpha', Score: 7 },
      { Name: 'Beta', Score: 9 },
      { Name: 'Gamma', Score: 3 },
    ];
    const table = pastedTable(rows);
    const { project } = applied(run(table, 'chartType.choose', CHOOSE_US_STATES));
    expect(project.geography).toEqual({
      source: { kind: 'bundled', id: 'us-states' },
      match: { columns: ['Name'] },
    });
    expect(mapWithoutFeatures(project).data).toEqual(keyedRows(table, [null, null, null]));
    expect(mapWithoutFeatures(project).encoding.color).toEqual({
      field: 'Score',
      type: 'quantitative',
      scale: { type: 'linear' },
    });
  });

  it('colors by the first numeric column that is not a match column', () => {
    const table = pastedTable([
      { Region: 'South', State: 'Texas', Households: 11, Rate: 4.2 },
      { Region: 'Midwest', State: 'Ohio', Households: 5, Rate: 4.6 },
      { Region: 'West', State: 'California', Households: 13, Rate: 5.4 },
    ]);
    const { project } = applied(run(table, 'chartType.choose', CHOOSE_US_STATES));
    expect(project.geography?.match).toEqual({ columns: ['State'] });
    expect(mapWithoutFeatures(project).encoding.color).toEqual({
      field: 'Households',
      type: 'quantitative',
      scale: { type: 'linear' },
    });
  });

  it('colors by the first other column as a category when no column is numeric', () => {
    const table = pastedTable([
      { State: 'Texas', Region: 'South' },
      { State: 'Ohio', Region: 'Midwest' },
      { State: 'California', Region: 'West' },
    ]);
    const { project } = applied(run(table, 'chartType.choose', CHOOSE_US_STATES));
    expect(project.geography?.match).toEqual({ columns: ['State'] });
    expect(mapWithoutFeatures(project).encoding.color).toEqual({
      field: 'Region',
      type: 'nominal',
    });
  });

  it('keeps chrome, theme, tooltip and the accessibility description of the chart it replaces', () => {
    const chrome = {
      title: 'Unemployment rate by state',
      subtitle: 'Percent of the labor force, 2024',
      source: 'Bureau of Labor Statistics',
    };
    const tooltip = [
      { field: 'State', type: 'nominal' as const },
      { field: 'Rate', type: 'quantitative' as const },
    ];
    const bars = newProject({
      mark: 'bar',
      data: STATE_RATES,
      encoding: {
        x: { field: 'Rate', type: 'quantitative' },
        y: { field: 'State', type: 'nominal' },
        tooltip,
      },
      chrome,
      theme: clarity,
      a11y: { description: 'Unemployment rate in four states.' },
    });
    const { project } = applied(run(bars, 'chartType.choose', CHOOSE_US_STATES));
    expect(mapWithoutFeatures(project)).toEqual({
      type: 'map',
      data: KEYED_STATE_RATES,
      geo: { objectKey: 'states', idField: 'id', projection: 'albersUsa' },
      encoding: {
        key: { field: REGION_KEY_FIELD, type: 'nominal' },
        color: { field: 'Rate', type: 'quantitative', scale: { type: 'linear' } },
        tooltip,
      },
      chrome,
      theme: clarity,
      a11y: { description: 'Unemployment rate in four states.' },
    });
  });

  it('refuses without a geography in the input or the project, listing the ids to send', () => {
    expect(run(pastedTable(STATE_RATES), 'chartType.choose', { type: CHOROPLETH })).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'Choose a geography for the map: set “geography” to world-countries, us-states, us-counties or europe-countries.',
    });
  });

  it('throws a plain Error, not a refusal, when the build is reached without the loaded set', () => {
    const def = chartTypeDef(CHOROPLETH);
    if (!def) throw new Error('Choropleth map is not registered');
    const build = () => def.build(columnInputSpec(pastedTable(STATE_RATES)), {}, {});
    expect(build).toThrow(
      new Error('The choropleth build needs the loaded geography in its build context.'),
    );
    expect(build).not.toThrow(CompositionError);
  });

  it('records nothing when the type is already in use and the choose names no geography', () => {
    const { project: choropleth } = applied(
      run(pastedTable(STATE_RATES), 'chartType.choose', CHOOSE_US_STATES),
    );
    const again = applied(run(choropleth, 'chartType.choose', { type: CHOROPLETH }));
    expect(again.project).toBe(choropleth);
    expect(again.label).toBe('Change chart type to Choropleth map');
  });

  it('refuses until the boundaries are loaded when the context has not loaded the set', () => {
    const result = run(pastedTable(STATE_RATES), 'chartType.choose', CHOOSE_US_STATES, {});
    expect(result).toEqual({
      ok: false,
      reason: 'refused',
      message: 'The US states boundaries are not loaded, so this change cannot run. Try again.',
    });
  });

  it('refuses an unknown geography id as input naming geography', () => {
    expect(
      run(pastedTable(STATE_RATES), 'chartType.choose', {
        type: CHOROPLETH,
        geography: 'atlantis',
      }),
    ).toEqual({
      ok: false,
      reason: 'input',
      message:
        '“geography” must be one of world-countries, us-states, us-counties, europe-countries; received "atlantis".',
    });
  });

  it('ignores a geography on a type that is not a map', () => {
    const table = pastedTable(STATE_RATES);
    const plain = applied(run(table, 'chartType.choose', { type: 'bar' }));
    const named = applied(run(table, 'chartType.choose', { type: 'bar', geography: 'us-states' }));
    expect(named).toEqual(plain);
    expect(named.project.geography).toBeUndefined();
    expect(named.project.chartType).toBe('bar');
  });

  it('refuses a map type chosen on a project with columns and no rows, saying it has no rows', () => {
    const noRows = newProject({
      type: 'table',
      data: [],
      columns: [{ key: 'State' }, { key: 'Rate' }],
    });
    expect(run(noRows, 'chartType.choose', CHOOSE_US_STATES)).toEqual({
      ok: false,
      reason: 'refused',
      message: 'This table has no rows. A map needs a row for each place and its value.',
    });
  });

  it('drops the geography and every Region id when the author switches to bars', () => {
    const table = pastedTable(STATE_RATES);
    const { project: choropleth } = applied(run(table, 'chartType.choose', CHOOSE_US_STATES));
    expect(JSON.stringify(choropleth.spec)).toContain(REGION_KEY_FIELD);
    expect(choropleth.geography).toBeDefined();

    const { project: bars, label } = applied(run(choropleth, 'chartType.choose', { type: 'bar' }));
    expect(label).toBe('Change chart type to Bar');
    expect(bars.chartType).toBe('bar');
    expect(bars.geography).toBeUndefined();
    expect(bars.spec.data).toEqual(table.source);
    expect(bars.spec.fields).toEqual(table.sourceFields);
    expect(JSON.stringify(bars.spec)).not.toContain(REGION_KEY_FIELD);
    expect(bars.sourceKey).toBe('_rowId');
  });

  it('keeps the column types the author set through a choropleth and back to bars or a table', () => {
    const pasted = newChartFromText('State,Code,Rate\nTexas,48,4.2\nOhio,39,4.6\nCalifornia,6,5.4');
    const typed = applied(
      run(pasted, 'data.setColumnType', { column: 'Code', type: 'text' }),
    ).project;
    const fields = {
      State: { type: 'text' },
      Code: { type: 'text' },
      Rate: { type: 'number' },
      _rowId: { type: 'text', role: 'identity' },
    };
    expect(typed.sourceFields).toEqual(fields);

    const { project: choropleth } = applied(run(typed, 'chartType.choose', CHOOSE_US_STATES));
    expect(choropleth.sourceFields).toEqual(fields);
    expect(choropleth.spec.fields).toEqual(fields);
    expect(choropleth.sourceKey).toBe('_rowId');

    const { project: bars } = applied(run(choropleth, 'chartType.choose', { type: 'bar' }));
    expect(bars.sourceFields).toEqual(fields);
    expect(bars.sourceKey).toBe('_rowId');
    expect(chartOf(bars.spec)?.encoding).toEqual({
      x: { field: 'Rate', type: 'quantitative' },
      y: { field: 'State', type: 'nominal' },
      key: { field: '_rowId', type: 'nominal' },
    });

    const { project: table } = applied(run(choropleth, 'chartType.choose', { type: 'table' }));
    expect(table.sourceFields).toEqual(fields);
    expect(table.sourceKey).toBe('_rowId');
  });

  it('changes the geography when choropleth is chosen again with another one', () => {
    const places = pastedTable([
      { Place: 'CA', Rate: 3.5 },
      { Place: 'Texas', Rate: 4.2 },
      { Place: 'Ohio', Rate: 4.6 },
    ]);
    const { project: states } = applied(run(places, 'chartType.choose', CHOOSE_US_STATES));
    expect(mapWithoutFeatures(states).data.map((row) => row[REGION_KEY_FIELD])).toEqual([
      '06',
      '48',
      '39',
    ]);

    const world = applied(
      run(states, 'chartType.choose', { type: CHOROPLETH, geography: 'world-countries' }),
    );
    expect(world.project).not.toBe(states);
    expect(world.project.geography).toEqual({
      source: { kind: 'bundled', id: 'world-countries' },
      match: { columns: ['Place'] },
    });
    expect(mapWithoutFeatures(world.project).geo).toEqual({
      objectKey: 'countries',
      idField: 'id',
      projection: 'equalEarth',
      features: undefined,
    });
    expect(mapOf(world.project.spec)?.geo.features).toEqual(WORLD_COUNTRIES.geo.features);
    expect(mapWithoutFeatures(world.project).data.map((row) => row[REGION_KEY_FIELD])).toEqual([
      '124',
      null,
      null,
    ]);
  });
});

describe('deriveChartType for maps', () => {
  const geo: GeoMapSpec['geo'] = { features: UNATTACHED_TOPOLOGY };
  const data = [{ State: 'Texas', Rate: 4.2, [REGION_KEY_FIELD]: '48' }];

  it('names a map keyed on Region id with no points choropleth', () => {
    const spec: GeoMapSpec = {
      type: 'map',
      data,
      geo,
      encoding: {
        key: { field: REGION_KEY_FIELD, type: 'nominal' },
        color: { field: 'Rate', type: 'quantitative' },
      },
    };
    expect(deriveChartType(spec)).toBe('choropleth');
  });

  it('names a map keyed on anything else a plain map, however its rows look', () => {
    const spec: GeoMapSpec = {
      type: 'map',
      data: [{ id: '48', Rate: 4.2 }],
      geo,
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'Rate', type: 'quantitative' },
      },
    };
    expect(deriveChartType(spec)).toBe('map');
    expect(deriveChartType({ ...spec, encoding: { color: spec.encoding.color } })).toBe('map');
  });

  it('does not call a map with a points layer on Region id a choropleth', () => {
    const spec: GeoMapSpec = {
      type: 'map',
      data,
      geo,
      encoding: { key: { field: REGION_KEY_FIELD, type: 'nominal' } },
      points: { data, feature: { field: REGION_KEY_FIELD, type: 'nominal' } },
    };
    expect(deriveChartType(spec)).not.toBe('choropleth');
  });

  it('leaves charts and tables as they were', () => {
    const table = pastedTable(STATE_RATES);
    const bars = applied(run(table, 'chartType.choose', { type: 'bar' })).project;
    expect(deriveChartType(table.spec)).toBe('table');
    expect(deriveChartType(bars.spec)).toBe('bar');
  });
});

describe('chartType.applyFirstSuggestion', () => {
  it('never picks a map, even for places and values with the set loaded', () => {
    const table = pastedTable(STATE_RATES);
    const profile = profileColumns(columnInputSpec(table));
    expect(suggestChartTypes(profile)).toEqual(['bar', 'column', 'donut']);
    const result = applied(run(table, 'chartType.applyFirstSuggestion', {}));
    expect(result.project.chartType).toBe('bar');
    expect(result.label).toBe('Change chart type to Bar');
    expect(result.project.geography).toBeUndefined();
  });
});

describe('a choropleth elsewhere in the gallery', () => {
  it('has no Columns roles to set', () => {
    expect(runPasted(choropleth(), 'columns.set', { role: 'values', columns: ['Rate'] })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Choropleth maps have no Values.',
    });
  });

  it('is never suggested, even for the geography question', () => {
    const profile = profileColumns(columnInputSpec(pastedTablePasted(STATE_RATES_PASTED)));
    expect(suggestChartTypes(profile, 'geography')).toEqual([]);
    expect(deriveChartType(choropleth().spec)).toBe('choropleth');
  });
});
