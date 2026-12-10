/**
 * Regressions for the choropleth type beyond `maps.test.ts`: the paths into and out of a map that
 * the given cases do not reach (a table, the first suggestion, a saved and reopened map, Columns),
 * a `Region id` key left over from an imported spec, a source that already has the column, the
 * author's match surviving a repeated choose, and rereading the source under a choropleth.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { csvFormat } from 'd3-dsv';
import { describe, expect, it } from 'vitest';
import { US_STATES, WORLD_COUNTRIES } from '../../test/fixtures/map-geographies';
import { deriveChartType } from '../chart-type';
import { type LoadedGeography, REGION_KEY_FIELD } from '../geography/types';
import { newChartFromText } from '../new-chart';
import { applyOperation } from '../operations/apply';
import { columnInputSpec } from '../operations/columns';
import type { OperationName, OperationResult } from '../operations/types';
import {
  newProject,
  parseProject,
  prepareProject,
  type StudioProject,
  serializeProject,
} from '../project';
import { mapOf, tableOf } from '../spec-kind';
import { profileColumns } from './assign';
import { suggestChartTypes } from './suggest';

const LOADED: Record<string, LoadedGeography> = {
  'us-states': US_STATES,
  'world-countries': WORLD_COUNTRIES,
};

function run(project: StudioProject, name: OperationName, input: unknown): OperationResult {
  return applyOperation(
    project,
    { name, input },
    { now: () => 0, newId: () => 'id', geography: (id) => LOADED[id] },
  );
}

function applied(result: OperationResult) {
  if (!result.ok) throw new Error(`${result.reason}: ${result.message}`);
  return result;
}

const STATE_RATES: DataRow[] = [
  { State: 'Texas', Rate: 4.2 },
  { State: 'Ohio', Rate: 4.6 },
  { State: 'California', Rate: 5.4 },
];

/** A table as the editor's paste makes it from CSV text, with its row ids. */
function pastedTable(data: DataRow[]): StudioProject {
  return newChartFromText(csvFormat(data));
}

function choropleth(table = pastedTable(STATE_RATES)): StudioProject {
  return applied(run(table, 'chartType.choose', { type: 'choropleth', geography: 'us-states' }))
    .project;
}

/** The author columns of a project's rows: each row without its row id. */
function authorRows(rows: readonly DataRow[]): DataRow[] {
  return rows.map(({ _rowId, ...row }) => row);
}

/** The region ids a map's prepared rows carry, in order. */
function regionKeys(project: StudioProject): unknown[] {
  return (mapOf(project.spec)?.data ?? []).map((row) => row[REGION_KEY_FIELD]);
}

describe('leaving a choropleth', () => {
  it('back to a table lists only the author columns and drops the geography', () => {
    const { project, label } = applied(run(choropleth(), 'chartType.choose', { type: 'table' }));
    expect(label).toBe('Change chart type to Table');
    expect(project.chartType).toBe('table');
    expect(project.geography).toBeUndefined();
    expect(authorRows(project.spec.data)).toEqual(STATE_RATES);
    expect(tableOf(project.spec)?.columns.map(({ key }) => key)).toEqual(['State', 'Rate']);
    expect(JSON.stringify(project.spec)).not.toContain(REGION_KEY_FIELD);
  });

  it('through the first suggestion picks bars without the Region id column', () => {
    const map = choropleth();
    expect(profileColumns(columnInputSpec(map)).columns.map(({ field }) => field)).toEqual([
      'State',
      'Rate',
    ]);
    const { project, label } = applied(run(map, 'chartType.applyFirstSuggestion', {}));
    expect(label).toBe('Change chart type to Bar');
    expect(project.geography).toBeUndefined();
    expect(authorRows(project.spec.data)).toEqual(STATE_RATES);
    expect(JSON.stringify(project.spec)).not.toContain(REGION_KEY_FIELD);
  });

  it('from an imported map keyed on Region id keys the bars on nothing', () => {
    const keyed = STATE_RATES.map((row, index) => ({
      ...row,
      [REGION_KEY_FIELD]: ['48', '39', '06'][index],
    }));
    const spec: GeoMapSpec = {
      type: 'map',
      data: keyed,
      geo: US_STATES.geo,
      encoding: {
        key: { field: REGION_KEY_FIELD, type: 'nominal' },
        color: { field: 'Rate', type: 'quantitative' },
      },
    };
    const imported = newProject(spec);
    expect(imported.chartType).toBe('choropleth');
    const { project } = applied(run(imported, 'chartType.choose', { type: 'bar' }));
    expect(project.chartType).toBe('bar');
    expect(project.sourceKey).toBeUndefined();
    expect(project.spec.data).toEqual(STATE_RATES);
    expect(JSON.stringify(project.spec)).not.toContain(REGION_KEY_FIELD);
  });

  it('after saving and reopening, without the boundaries loaded', () => {
    const reopened = parseProject(serializeProject(choropleth()));
    expect(reopened.chartType).toBe('choropleth');
    const result = applyOperation(
      reopened,
      { name: 'chartType.choose', input: { type: 'bar' } },
      { now: () => 0, newId: () => 'id' },
    );
    const { project } = applied(result);
    expect(project.chartType).toBe('bar');
    expect(project.geography).toBeUndefined();
    expect(authorRows(project.spec.data)).toEqual(STATE_RATES);
  });
});

describe('choosing a choropleth', () => {
  it('again on the same geography records nothing', () => {
    const map = choropleth();
    const again = applied(
      run(map, 'chartType.choose', { type: 'choropleth', geography: 'us-states' }),
    );
    expect(again.project).toBe(map);
  });

  it('again with an assignment records nothing, since a map has no roles', () => {
    const map = choropleth();
    const again = applied(
      run(map, 'chartType.choose', {
        type: 'choropleth',
        geography: 'us-states',
        assignment: { values: ['Rate'] },
      }),
    );
    expect(again.project).toBe(map);
  });

  it('again keeps the places the author assigned and ignored', () => {
    const table = pastedTable([...STATE_RATES, { State: 'Puerto Rico', Rate: 6.1 }]);
    const map = choropleth(table);
    const match = { columns: ['State'], assign: { California: '01' }, ignore: ['Puerto Rico'] };
    const matched = prepareProject(
      { ...map, geography: { source: { kind: 'bundled', id: 'us-states' }, match } },
      map.recipe,
    );
    expect(regionKeys(matched)).toEqual(['48', '39', '01', null]);
    for (const input of [
      { type: 'choropleth' },
      { type: 'choropleth', geography: 'us-states' },
      { type: 'choropleth', assignment: {} },
    ]) {
      const { project } = applied(run(matched, 'chartType.choose', input));
      expect(project.geography).toEqual({ source: { kind: 'bundled', id: 'us-states' }, match });
      expect(regionKeys(project)).toEqual(['48', '39', '01', null]);
    }
  });

  it('refuses a source that already has a Region id column', () => {
    const table = pastedTable(STATE_RATES.map((row) => ({ ...row, [REGION_KEY_FIELD]: 'x' })));
    expect(run(table, 'chartType.choose', { type: 'choropleth', geography: 'us-states' })).toEqual({
      ok: false,
      reason: 'refused',
      message:
        '“Region id” is the name the map gives its matched regions. Use another column name.',
    });
  });

  it('refuses an unknown geography id even when the type is not a map', () => {
    expect(
      run(pastedTable(STATE_RATES), 'chartType.choose', { type: 'bar', geography: 'mars' }),
    ).toEqual({
      ok: false,
      reason: 'input',
      message:
        '“geography” must be one of world-countries, us-states, us-counties, europe-countries; received "mars".',
    });
  });
});

describe('rereading the source under a choropleth', () => {
  it('keeps the map and its keys when a header row off keeps the column names', () => {
    const table = newChartFromText('Column 1,Column 2\nTexas,4.2\nOhio,4.6');
    const map = choropleth(table);
    expect(map.geography?.match).toEqual({ columns: ['Column 1'] });
    const { project, label } = applied(run(map, 'data.setHeaderRow', { on: false }));
    expect(label).toBe('Read the first row as data');
    expect(project.chartType).toBe('choropleth');
    expect(project.geography).toEqual(map.geography);
    expect(authorRows(mapOf(project.spec)?.data ?? [])).toEqual([
      { 'Column 1': 'Column 1', 'Column 2': 'Column 2', [REGION_KEY_FIELD]: null },
      { 'Column 1': 'Texas', 'Column 2': '4.2', [REGION_KEY_FIELD]: '48' },
      { 'Column 1': 'Ohio', 'Column 2': '4.6', [REGION_KEY_FIELD]: '39' },
    ]);
  });

  it('keeps the map and its keys when a swap keeps the column names', () => {
    const map = choropleth(newChartFromText('State,Texas,Ohio\nTexas,0,5\nOhio,5,0'));
    expect(map.geography?.match).toEqual({ columns: ['State'] });
    const { project, label } = applied(run(map, 'data.transpose', {}));
    expect(label).toBe('Swap rows and columns');
    expect(project.chartType).toBe('choropleth');
    expect(project.geography).toEqual(map.geography);
    expect(mapOf(project.spec)?.encoding).toEqual(mapOf(map.spec)?.encoding);
    expect(authorRows(mapOf(project.spec)?.data ?? [])).toEqual([
      { State: 'Texas', Texas: 0, Ohio: 5, [REGION_KEY_FIELD]: '48' },
      { State: 'Ohio', Texas: 5, Ohio: 0, [REGION_KEY_FIELD]: '39' },
    ]);
  });

  it('refuses a header row off that loses the place column, and leaves the map as it was', () => {
    const map = choropleth(newChartFromText('State,Column 2\nTexas,4.2\nOhio,4.6'));
    expect(map.geography?.match).toEqual({ columns: ['State'] });
    expect(run(map, 'data.setHeaderRow', { on: false })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'State is in the chart. Take it out in Visualize before changing the header row.',
    });
    expect(regionKeys(map)).toEqual(['48', '39']);
  });

  it('refuses a swap that loses the value column', () => {
    expect(run(choropleth(), 'data.transpose', {})).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Rate is in the chart. Take it out in Visualize before swapping rows and columns.',
    });
  });
});

describe('a choropleth elsewhere in the gallery', () => {
  it('has no Columns roles to set', () => {
    expect(run(choropleth(), 'columns.set', { role: 'values', columns: ['Rate'] })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Choropleth maps have no Values.',
    });
  });

  it('is never suggested, even for the geography question', () => {
    const profile = profileColumns(columnInputSpec(pastedTable(STATE_RATES)));
    expect(suggestChartTypes(profile, 'geography')).toEqual([]);
    expect(deriveChartType(choropleth().spec)).toBe('choropleth');
  });
});
