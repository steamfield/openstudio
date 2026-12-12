/** Map operations: undo labels, cases found while building, and source identity after edits. */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  choroplethProject,
  US_COUNTIES,
  US_STATES,
  WORLD_COUNTRIES,
} from '../../test/fixtures/map-geographies';
import { dataTable } from '../../test/generate/tables-custom';
import { attachGeography } from '../geography/attach';
import { readColorScale } from '../geography/color-scale';
import { newProject, parseProject, type StudioProject, serializeProject } from '../project';
import { mapOf } from '../spec-kind';
import { NO_SETS, refused, regionKeys, run } from './map.test-support';
import type { OperationName } from './types';

function appliedRefusal(project: StudioProject, name: OperationName, input: unknown) {
  const result = run(project, name, input);
  if (!result.ok) throw new Error(`${name} did not apply: ${result.message}`);
  return result;
}

function scaleModel(project: StudioProject) {
  return readColorScale(mapOf(project.spec) as GeoMapSpec);
}

describe('map operation labels', () => {
  const project = choroplethProject({ scale: { scheme: 'blue' } });

  it('names continuous, equal-range, equal-count and custom scales in the control words', () => {
    expect(
      [
        { mode: 'continuous' },
        { mode: 'stepped', method: 'equal', classes: 4 },
        { mode: 'stepped', method: 'quantile', classes: 5 },
        { mode: 'stepped', method: 'custom', breaks: [3, 4, 5] },
      ].map((input) => appliedRefusal(project, 'map.setColorScale', input).label),
    ).toEqual([
      'Color the map on a continuous scale',
      'Color the map in 4 steps with equal ranges',
      'Color the map in 5 steps with equal counts',
      'Color the map in 4 custom steps',
    ]);
  });

  it('names a moved midpoint as centering, and a new scale with its midpoint', () => {
    const diverging = choroplethProject({ scale: { scheme: 'redBlue' } });
    const continuous = appliedRefusal(diverging, 'map.setColorScale', {
      mode: 'continuous',
    }).project;
    const quantile = appliedRefusal(diverging, 'map.setColorScale', {
      mode: 'stepped',
      method: 'quantile',
      classes: 5,
    }).project;
    const centered = appliedRefusal(continuous, 'map.setColorScale', {
      mode: 'continuous',
      midpoint: 4,
    }).project;
    expect([
      appliedRefusal(continuous, 'map.setColorScale', { mode: 'continuous', midpoint: 4 }).label,
      appliedRefusal(centered, 'map.setColorScale', { mode: 'continuous', midpoint: 4.5 }).label,
      appliedRefusal(centered, 'map.setColorScale', { mode: 'continuous' }).label,
      appliedRefusal(quantile, 'map.setColorScale', {
        mode: 'stepped',
        method: 'quantile',
        classes: 5,
        midpoint: 1250,
      }).label,
      appliedRefusal(quantile, 'map.setColorScale', { mode: 'continuous', midpoint: 4 }).label,
      appliedRefusal(quantile, 'map.setColorScale', {
        mode: 'stepped',
        method: 'quantile',
        classes: 4,
        midpoint: 4,
      }).label,
    ]).toEqual([
      'Center the map colors on 4',
      'Center the map colors on 4.5',
      'Stop centering the map colors',
      'Center the map colors on 1,250',
      'Color the map on a continuous scale centered on 4',
      'Color the map in 4 steps with equal counts centered on 4',
    ]);
  });

  it('names edited custom breaks, listing four and counting the rest', () => {
    const custom = appliedRefusal(project, 'map.setColorScale', {
      mode: 'stepped',
      method: 'custom',
      breaks: [3, 4, 5],
    }).project;
    expect(
      [
        [3, 4.5, 5],
        [3, 4],
        [2500, 3000, 3500, 4000, 4500, 5000],
      ].map(
        (breaks) =>
          appliedRefusal(custom, 'map.setColorScale', { mode: 'stepped', method: 'custom', breaks })
            .label,
      ),
    ).toEqual([
      'Set the map breaks to 3, 4.5 and 5',
      'Set the map breaks to 3 and 4',
      'Set the map breaks to 2,500, 3,000, 3,500, 4,000 and 2 more',
    ]);
  });

  it('names a palette by the name the palette menu shows', () => {
    expect(appliedRefusal(project, 'map.setPalette', { scheme: 'redBlue' }).label).toBe(
      'Set the map palette to Red to blue',
    );
  });

  it('names places put back on the map, one by name and several by count', () => {
    const ignored = appliedRefusal(project, 'map.ignorePlace', {
      places: ['Texas', 'Georgia'],
      ignored: true,
    });
    expect(
      [['Texas'], ['Texas', 'Georgia']].map(
        (places) =>
          appliedRefusal(ignored.project, 'map.ignorePlace', { places, ignored: false }).label,
      ),
    ).toEqual(['Put “Texas” back on the map', 'Put 2 places back on the map']);
  });

  it('names both columns of a two-column match', () => {
    const rows: DataRow[] = dataTable([
      { County: 'Washington County', State: 'Oregon', Rate: 3.1 },
    ]).rows;
    const counties = choroplethProject({ set: US_COUNTIES, rows, match: { columns: ['County'] } });
    expect(
      appliedRefusal(counties, 'map.setMatchColumns', { columns: ['County', 'State'] }).label,
    ).toBe('Match map places by County and State');
  });
});

describe('map operations found while building', () => {
  it('keeps a stepped scale through a palette change, custom breaks included', () => {
    const custom = appliedRefusal(
      choroplethProject({ scale: { scheme: 'blue' } }),
      'map.setColorScale',
      {
        mode: 'stepped',
        method: 'custom',
        breaks: [3, 4, 5],
      },
    );
    const recolored = appliedRefusal(custom.project, 'map.setPalette', { scheme: 'orange' });
    expect(scaleModel(recolored.project)).toEqual({
      mode: 'stepped',
      method: 'custom',
      breaks: [3, 4, 5],
    });
    const before = mapOf(custom.project.spec)?.encoding.color?.scale?.range;
    const after = mapOf(recolored.project.spec)?.encoding.color?.scale?.range;
    expect([before?.length, after?.length]).toEqual([4, 4]);
    expect(after).not.toEqual(before);
  });

  it('refuses a sequential palette while the scale has a midpoint', () => {
    const centered = appliedRefusal(
      choroplethProject({ scale: { scheme: 'redBlue' } }),
      'map.setColorScale',
      { mode: 'continuous', midpoint: 4 },
    );
    expect(run(centered.project, 'map.setPalette', { scheme: 'blue' })).toEqual(
      refused("The blue palette has no midpoint, and this map's is 4. Clear the midpoint first."),
    );
    expect(appliedRefusal(centered.project, 'map.setPalette', { scheme: 'brownTeal' }).label).toBe(
      'Set the map palette to Brown to teal',
    );
  });

  it('matches an ignored place once it is assigned a region', () => {
    const ignored = appliedRefusal(choroplethProject(), 'map.ignorePlace', {
      places: ['Washington DC', 'Puerto Rico'],
      ignored: true,
    });
    const assigned = appliedRefusal(ignored.project, 'map.assignRegion', {
      place: 'Washington DC',
      featureId: '11',
    });
    expect(assigned.project.geography?.match).toEqual({
      columns: ['State'],
      assign: { 'Washington DC': '11' },
      ignore: ['Puerto Rico'],
    });
    expect(regionKeys(assigned.project)).toEqual(['01', '06', '13', '48', '11', null]);
  });

  it('keeps the place column when the new set matches no column', () => {
    const states = choroplethProject();
    const result = appliedRefusal(states, 'map.setGeography', { id: 'world-countries' });
    expect(result.project.geography).toEqual({
      source: { kind: 'bundled', id: 'world-countries' },
      match: { columns: ['State'] },
    });
    expect(regionKeys(result.project)).toEqual([null, null, null, null, null, null]);
    expect(mapOf(result.project.spec)?.geo).toEqual(WORLD_COUNTRIES.geo);
  });

  it('takes two match columns on an unloaded set, since its key parts are not known yet', () => {
    const rows: DataRow[] = dataTable([
      { County: 'Washington County', State: 'Oregon', Rate: 3.1 },
    ]).rows;
    const saved = serializeProject(
      choroplethProject({ set: US_COUNTIES, rows, match: { columns: ['County'] } }),
    );
    const result = run(
      parseProject(saved),
      'map.setMatchColumns',
      { columns: ['County', 'State'] },
      NO_SETS,
    );
    expect(result).toMatchObject({ ok: true, label: 'Match map places by County and State' });
  });
});

describe('the source identity after map edits', () => {
  const fields: NonNullable<StudioProject['sourceFields']> = {
    State: { type: 'text' },
    Rate: { type: 'number' },
  };
  /** A choropleth whose source columns carry field types, as an imported table's do. */
  const typed = (() => {
    const project = choroplethProject({ scale: { scheme: 'blue' } });
    const map = mapOf(project.spec) as GeoMapSpec;
    return attachGeography(
      { ...project, sourceFields: fields, spec: { ...map, fields } },
      US_STATES,
    );
  })();

  it.each<[OperationName, unknown]>([
    ['map.setMeasure', { field: 'Rate' }],
    ['map.setPalette', { scheme: 'green' }],
    ['map.setColorScale', { mode: 'stepped', method: 'quantile', classes: 5 }],
    ['map.setMatchColumns', { columns: ['Rate'] }],
  ])('%s leaves no Region id in the source key or source fields', (name, input) => {
    const { project } = appliedRefusal(typed, name, input);
    expect([project.sourceKey, project.sourceFields]).toEqual([undefined, fields]);
  });

  it('a map joined on its own column keeps the source key it has', () => {
    const map = mapOf(choroplethProject({ scale: { scheme: 'blue' } }).spec) as GeoMapSpec;
    const { geography: _geography, ...plain } = newProject({
      ...map,
      encoding: { ...map.encoding, key: { field: 'State', type: 'nominal' } },
    });
    const legacy: StudioProject = { ...plain, sourceKey: 'State' };

    expect(appliedRefusal(legacy, 'map.setPalette', { scheme: 'green' }).project.sourceKey).toBe(
      'State',
    );
  });
});
