/**
 * The map operations' sentences and labels the plan leaves to the build, pinned exactly, and the
 * cases found while building them: palette changes that keep the scale, places assigned after
 * being ignored, and the place-column fallback when a new set matches nothing.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  choroplethProject,
  LOADED_SETS,
  US_COUNTIES,
  US_STATES,
  WORLD_COUNTRIES,
} from '../../test/fixtures/map-geographies';
import { attachGeography } from '../geography/attach';
import { readColorScale } from '../geography/color-scale';
import type { GeographyLookup } from '../geography/types';
import { newProject, parseProject, type StudioProject, serializeProject } from '../project';
import { mapOf } from '../spec-kind';
import { applyOperation } from './apply';
import type { OperationName, OperationResult } from './types';

const NO_SETS: GeographyLookup = () => undefined;

function run(
  project: StudioProject,
  name: OperationName,
  input: unknown,
  geography: GeographyLookup = LOADED_SETS,
): OperationResult {
  return applyOperation(project, { name, input }, { now: () => 0, newId: () => 'id', geography });
}

function applied(project: StudioProject, name: OperationName, input: unknown) {
  const result = run(project, name, input);
  if (!result.ok) throw new Error(`${name} did not apply: ${result.message}`);
  return result;
}

function refused(message: string) {
  return { ok: false, reason: 'refused', message };
}

function badInput(message: string) {
  return { ok: false, reason: 'input', message };
}

function scaleModel(project: StudioProject) {
  return readColorScale(mapOf(project.spec) as GeoMapSpec);
}

function regionKeys(project: StudioProject): unknown[] {
  return (project.spec.data as DataRow[]).map((row) => row['Region id']);
}

const bars = newProject({
  mark: 'bar',
  data: [{ Place: 'a', Value: 1 }],
  encoding: {
    x: { field: 'Place', type: 'nominal' },
    y: { field: 'Value', type: 'quantitative' },
  },
});

describe('map operation refusals', () => {
  it('names what the chart is when a map setting is sent to it, from either map module', () => {
    expect(run(bars, 'map.setMatchColumns', { columns: ['Place'] })).toEqual(
      refused(
        'This setting applies to maps, and this chart is a Column chart. Choose a map type first.',
      ),
    );
    expect(run(bars, 'map.setPalette', { scheme: 'blue' })).toEqual(
      refused(
        'This setting applies to maps, and this chart is a Column chart. Choose a map type first.',
      ),
    );
    const area = newProject({ ...bars.spec, mark: 'area' } as typeof bars.spec);
    expect(run(area, 'map.setColorScale', { mode: 'continuous' })).toEqual(
      refused(
        'This setting applies to maps, and this chart is an Area chart. Choose a map type first.',
      ),
    );
  });

  it('asks for a geography on a map that names none, and for a place column on one with no match', () => {
    const { geography: _geography, ...plain } = choroplethProject();
    expect(run(plain, 'map.ignorePlace', { places: ['Texas'], ignored: true })).toEqual(
      refused(
        'This map has no geography to match places to. Choose Choropleth map to give it one.',
      ),
    );
    const unmatched = choroplethProject();
    const noMatch = { ...unmatched, geography: { source: { kind: 'bundled', id: 'us-states' } } };
    expect(
      run(noMatch as StudioProject, 'map.assignRegion', { place: 'Texas', featureId: '48' }),
    ).toEqual(refused('Choose the column of places first.'));
  });

  it('names an unknown match column and lists the columns there are', () => {
    expect(run(choroplethProject(), 'map.setMatchColumns', { columns: ['Nowhere'] })).toEqual(
      refused('There is no “Nowhere” column in the map data. Choose one of State, Rate.'),
    );
  });

  it('lists the first eight columns and counts the rest when a wide table has no such column', () => {
    const row = Object.fromEntries(
      ['State', ...Array.from({ length: 10 }, (_, index) => `Year ${2015 + index}`)].map(
        (column, index) => [column, index === 0 ? 'Texas' : index],
      ),
    );
    const wide = choroplethProject({ rows: [row], measure: 'Year 2015' });
    expect(run(wide, 'map.setMatchColumns', { columns: ['Nowhere'] })).toEqual(
      refused(
        'There is no “Nowhere” column in the map data. Choose one of State, Year 2015, Year 2016, Year 2017, Year 2018, Year 2019, Year 2020, Year 2021 and 3 more.',
      ),
    );
  });

  it('refuses two columns on a one-part set, naming it', () => {
    expect(run(choroplethProject(), 'map.setMatchColumns', { columns: ['State', 'Rate'] })).toEqual(
      refused('US states matches places on one column. Choose one place column.'),
    );
  });

  it('refuses the match column and Region id as the measure', () => {
    expect(run(choroplethProject(), 'map.setMeasure', { field: 'State' })).toEqual(
      refused('The map matches places on State. Choose a column of values to color by.'),
    );
    expect(run(choroplethProject(), 'map.setMeasure', { field: 'Region id' })).toEqual(
      refused('Region id holds the matched regions. Choose a column of values to color by.'),
    );
  });

  it('refuses to give a geography to a map joined on its own feature ids', () => {
    const map = mapOf(choroplethProject().spec) as GeoMapSpec;
    const legacy = newProject({
      ...map,
      encoding: { ...map.encoding, key: { field: 'State', type: 'nominal' } },
    });
    expect(run(legacy, 'map.setGeography', { id: 'us-states' })).toEqual(
      refused('Choose Choropleth map first to give this map a geography.'),
    );
  });

  it('rejects class counts, breaks and midpoints that do not fit the scale', () => {
    const project = choroplethProject({ scale: { scheme: 'redBlue' } });
    const scale = (input: unknown) => run(project, 'map.setColorScale', input);
    expect(scale({ mode: 'stepped', method: 'equal', classes: 10 })).toEqual(
      badInput('“classes” must be a whole number from 2 to 9.'),
    );
    expect(scale({ mode: 'stepped', method: 'quantile', classes: 4.5 })).toEqual(
      badInput('“classes” must be a whole number from 2 to 9.'),
    );
    expect(scale({ mode: 'stepped', method: 'custom', breaks: [4] })).toEqual(
      badInput('“breaks” must list at least two numbers.'),
    );
    expect(
      scale({ mode: 'stepped', method: 'custom', breaks: [1, 2, 3, 4, 5, 6, 7, 8, 9] }),
    ).toEqual(
      badInput('“breaks” lists 9 numbers; a map draws at most 9 steps, so give at most 8 breaks.'),
    );
    expect(scale({ mode: 'stepped', method: 'custom', breaks: [1, 2, 3, 4, 5, 6, 7, 8] }).ok).toBe(
      true,
    );
    expect(scale({ mode: 'stepped', method: 'custom', breaks: [3, 4], midpoint: 3 })).toEqual(
      badInput('“midpoint” applies only to continuous scales and equal-count steps.'),
    );
    expect(scale({ mode: 'continuous', classes: 5 })).toEqual(
      badInput('“classes” applies only to stepped scales.'),
    );
    expect(scale({ mode: 'stepped', method: 'equal', classes: 5, breaks: [1, 2] })).toEqual(
      badInput('“breaks” applies only to custom steps.'),
    );
    expect(run(project, 'map.ignorePlace', { places: [], ignored: true })).toEqual(
      badInput('“places” must list at least one place.'),
    );
  });

  it('refuses a midpoint on a sequential palette and on the automatic one', () => {
    for (const scale of [{ scheme: 'blue' }, undefined])
      expect(
        run(choroplethProject({ scale }), 'map.setColorScale', { mode: 'continuous', midpoint: 4 }),
      ).toEqual(
        refused(
          `The ${scale?.scheme ?? 'automatic'} palette has no midpoint. Choose redBlue or brownTeal first.`,
        ),
      );
  });
});

describe('map operation labels', () => {
  const project = choroplethProject({ scale: { scheme: 'blue' } });

  it('names continuous, equal-range, equal-count and custom scales in the control words', () => {
    expect(
      [
        { mode: 'continuous' },
        { mode: 'stepped', method: 'equal', classes: 4 },
        { mode: 'stepped', method: 'quantile', classes: 5 },
        { mode: 'stepped', method: 'custom', breaks: [3, 4, 5] },
      ].map((input) => applied(project, 'map.setColorScale', input).label),
    ).toEqual([
      'Color the map on a continuous scale',
      'Color the map in 4 steps with equal ranges',
      'Color the map in 5 steps with equal counts',
      'Color the map in 4 custom steps',
    ]);
  });

  it('names a moved midpoint as centering, and a new scale with its midpoint', () => {
    const diverging = choroplethProject({ scale: { scheme: 'redBlue' } });
    const continuous = applied(diverging, 'map.setColorScale', { mode: 'continuous' }).project;
    const quantile = applied(diverging, 'map.setColorScale', {
      mode: 'stepped',
      method: 'quantile',
      classes: 5,
    }).project;
    const centered = applied(continuous, 'map.setColorScale', {
      mode: 'continuous',
      midpoint: 4,
    }).project;
    expect([
      applied(continuous, 'map.setColorScale', { mode: 'continuous', midpoint: 4 }).label,
      applied(centered, 'map.setColorScale', { mode: 'continuous', midpoint: 4.5 }).label,
      applied(centered, 'map.setColorScale', { mode: 'continuous' }).label,
      applied(quantile, 'map.setColorScale', {
        mode: 'stepped',
        method: 'quantile',
        classes: 5,
        midpoint: 1250,
      }).label,
      applied(quantile, 'map.setColorScale', { mode: 'continuous', midpoint: 4 }).label,
      applied(quantile, 'map.setColorScale', {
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
    const custom = applied(project, 'map.setColorScale', {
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
          applied(custom, 'map.setColorScale', { mode: 'stepped', method: 'custom', breaks }).label,
      ),
    ).toEqual([
      'Set the map breaks to 3, 4.5 and 5',
      'Set the map breaks to 3 and 4',
      'Set the map breaks to 2,500, 3,000, 3,500, 4,000 and 2 more',
    ]);
  });

  it('names a palette by the name the palette menu shows', () => {
    expect(applied(project, 'map.setPalette', { scheme: 'redBlue' }).label).toBe(
      'Set the map palette to Red to blue',
    );
  });

  it('names places put back on the map, one by name and several by count', () => {
    const ignored = applied(project, 'map.ignorePlace', {
      places: ['Texas', 'Georgia'],
      ignored: true,
    });
    expect(
      [['Texas'], ['Texas', 'Georgia']].map(
        (places) => applied(ignored.project, 'map.ignorePlace', { places, ignored: false }).label,
      ),
    ).toEqual(['Put “Texas” back on the map', 'Put 2 places back on the map']);
  });

  it('names both columns of a two-column match', () => {
    const rows: DataRow[] = [{ County: 'Washington County', State: 'Oregon', Rate: 3.1 }];
    const counties = choroplethProject({ set: US_COUNTIES, rows, match: { columns: ['County'] } });
    expect(applied(counties, 'map.setMatchColumns', { columns: ['County', 'State'] }).label).toBe(
      'Match map places by County and State',
    );
  });
});

describe('map operations found while building', () => {
  it('keeps a stepped scale through a palette change, custom breaks included', () => {
    const custom = applied(choroplethProject({ scale: { scheme: 'blue' } }), 'map.setColorScale', {
      mode: 'stepped',
      method: 'custom',
      breaks: [3, 4, 5],
    });
    const recolored = applied(custom.project, 'map.setPalette', { scheme: 'orange' });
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
    const centered = applied(
      choroplethProject({ scale: { scheme: 'redBlue' } }),
      'map.setColorScale',
      { mode: 'continuous', midpoint: 4 },
    );
    expect(run(centered.project, 'map.setPalette', { scheme: 'blue' })).toEqual(
      refused("The blue palette has no midpoint, and this map's is 4. Clear the midpoint first."),
    );
    expect(applied(centered.project, 'map.setPalette', { scheme: 'brownTeal' }).label).toBe(
      'Set the map palette to Brown to teal',
    );
  });

  it('matches an ignored place once it is assigned a region', () => {
    const ignored = applied(choroplethProject(), 'map.ignorePlace', {
      places: ['Washington DC', 'Puerto Rico'],
      ignored: true,
    });
    const assigned = applied(ignored.project, 'map.assignRegion', {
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
    const result = applied(states, 'map.setGeography', { id: 'world-countries' });
    expect(result.project.geography).toEqual({
      source: { kind: 'bundled', id: 'world-countries' },
      match: { columns: ['State'] },
    });
    expect(regionKeys(result.project)).toEqual([null, null, null, null, null, null]);
    expect(mapOf(result.project.spec)?.geo).toEqual(WORLD_COUNTRIES.geo);
  });

  it('takes two match columns on an unloaded set, since its key parts are not known yet', () => {
    const rows: DataRow[] = [{ County: 'Washington County', State: 'Oregon', Rate: 3.1 }];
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
    const { project } = applied(typed, name, input);
    expect([project.sourceKey, project.sourceFields]).toEqual([undefined, fields]);
  });

  it('a map joined on its own column keeps the source key it has', () => {
    const map = mapOf(choroplethProject({ scale: { scheme: 'blue' } }).spec) as GeoMapSpec;
    const { geography: _geography, ...plain } = newProject({
      ...map,
      encoding: { ...map.encoding, key: { field: 'State', type: 'nominal' } },
    });
    const legacy: StudioProject = { ...plain, sourceKey: 'State' };

    expect(applied(legacy, 'map.setPalette', { scheme: 'green' }).project.sourceKey).toBe('State');
  });
});
