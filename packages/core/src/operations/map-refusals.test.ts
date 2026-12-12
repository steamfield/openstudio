/** Map operations on an unloaded map, on a chart, and their refusals. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { choroplethProject } from '../../test/fixtures/map-geographies';
import { dataTable } from '../../test/generate/tables-custom';
import { needsGeography } from '../geography/reference';
import { newProject, type StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import {
  NO_SETS,
  refused,
  regionKeys,
  rejectedAs,
  run,
  scaleOf,
  splitRange,
  unattached,
} from './map.test-support';
import type { OperationName } from './types';

function badInput(message: string) {
  return { ok: false, reason: 'input', message };
}

// Keep the imported channels and metadata that this test reads.
const bars = newProject({
  mark: 'bar',
  data: dataTable([{ Place: 'a', Value: 1 }]).rows,
  encoding: {
    x: { field: 'Place', type: 'nominal' },
    y: { field: 'Value', type: 'quantitative' },
  },
});

describe('map operations on a map whose boundaries are not loaded', () => {
  const closed = unattached(choroplethProject({ scale: { scheme: 'blue' } }));

  it('matches on other columns without the set, leaving every key null', () => {
    const result = run(closed, 'map.setMatchColumns', { columns: ['Rate'] }, NO_SETS);

    expect(result).toMatchObject({ ok: true, label: 'Match map places by Rate' });
    if (!result.ok) return;
    expect(result.project.geography?.match).toEqual({ columns: ['Rate'] });
    expect(needsGeography(result.project)).toBe('us-states');
    expect(regionKeys(result.project)).toEqual([null, null, null, null, null, null]);
  });

  it('ignores places and sets the color scale', () => {
    const ignored = run(closed, 'map.ignorePlace', { places: ['Texas'], ignored: true }, NO_SETS);
    expect(ignored).toMatchObject({ ok: true, label: 'Leave “Texas” off the map' });
    if (!ignored.ok) return;
    expect(ignored.project.geography?.match).toEqual({ columns: ['State'], ignore: ['Texas'] });

    const scaled = run(
      ignored.project,
      'map.setColorScale',
      { mode: 'stepped', method: 'quantile', classes: 6 },
      NO_SETS,
    );
    expect(scaled).toMatchObject({ ok: true, label: 'Color the map in 6 steps with equal counts' });
    if (!scaled.ok) return;
    expect(splitRange(scaleOf(scaled.project)).range).toHaveLength(6);
    expect(needsGeography(scaled.project)).toBe('us-states');
  });
});

describe('map operations on a chart', () => {
  // Keep the imported channels and metadata that this test reads.
  const chart = newProject({
    mark: 'bar',
    data: dataTable([{ Place: 'a', Value: 1 }]).rows,
    encoding: {
      x: { field: 'Place', type: 'nominal' },
      y: { field: 'Value', type: 'quantitative' },
    },
  });
  const calls: [OperationName, unknown][] = [
    ['map.setGeography', { id: 'us-states' }],
    ['map.setMatchColumns', { columns: ['Place'] }],
    ['map.assignRegion', { place: 'a', featureId: '01' }],
    ['map.ignorePlace', { places: ['a'], ignored: true }],
    ['map.setColorScale', { mode: 'continuous' }],
  ];

  it.each(calls)('%s refuses', (name, input) => {
    rejectedAs(run(chart, name, input), 'refused');
  });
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
