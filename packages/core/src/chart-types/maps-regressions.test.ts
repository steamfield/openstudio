/**
 * Regressions for the choropleth type beyond `maps.test.ts`: the paths into and out of a map that
 * the given cases do not reach (a table, the first suggestion, a saved and reopened map, Columns),
 * a `Region id` key left over from an imported spec, and a source that already has the column.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { deriveChartType } from '../chart-type';
import { type LoadedGeography, REGION_KEY_FIELD } from '../geography/types';
import { applyOperation } from '../operations/apply';
import { columnInputSpec } from '../operations/columns';
import type { OperationName, OperationResult } from '../operations/types';
import { newProject, parseProject, type StudioProject, serializeProject } from '../project';
import { tableOf } from '../spec-kind';
import { profileColumns } from './assign';
import { US_STATES, WORLD_COUNTRIES } from './fixtures/map-geographies';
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

function pastedTable(data: DataRow[]): StudioProject {
  return newProject({
    type: 'table',
    data,
    columns: Object.keys(data[0] ?? {}).map((key) => ({ key })),
  });
}

function choropleth(): StudioProject {
  return applied(
    run(pastedTable(STATE_RATES), 'chartType.choose', {
      type: 'choropleth',
      geography: 'us-states',
    }),
  ).project;
}

describe('leaving a choropleth', () => {
  it('back to a table lists only the author columns and drops the geography', () => {
    const { project, label } = applied(run(choropleth(), 'chartType.choose', { type: 'table' }));
    expect(label).toBe('Change chart type to Table');
    expect(project.chartType).toBe('table');
    expect(project.geography).toBeUndefined();
    expect(project.spec.data).toEqual(STATE_RATES);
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
    expect(project.spec.data).toEqual(STATE_RATES);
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
    expect(project.spec.data).toEqual(STATE_RATES);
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

  it('refuses a source that already has a Region id column', () => {
    const table = pastedTable(STATE_RATES.map((row) => ({ ...row, [REGION_KEY_FIELD]: 'x' })));
    expect(run(table, 'chartType.choose', { type: 'choropleth', geography: 'us-states' })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Rename the Region id column before matching places.',
    });
  });

  it('refuses an unknown geography id even when the type is not a map', () => {
    expect(
      run(pastedTable(STATE_RATES), 'chartType.choose', { type: 'bar', geography: 'mars' }),
    ).toEqual({
      ok: false,
      reason: 'input',
      message:
        '“geography” must be one of world-countries, us-states, us-counties, europe-countries.',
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
