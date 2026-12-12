/**
 * Symbol sizes as OpenChart draws them: by default a symbol's area is proportional to its value,
 * the size key keys the same scale, a smallest radius above 0 is a floor, a column with negative
 * values runs from its smallest value to its largest, and a map saved before the domain was
 * written draws as it did until the author changes its size settings.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { US_STATES } from '../../test/fixtures/map-geographies';
import {
  applied,
  pastedTable,
  run,
  sizedBy,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { dataTable } from '../../test/generate/tables-custom';
import { parseProject, type StudioProject, serializeProject } from '../project';
import { mapOf } from '../spec-kind';
import { attachGeography } from './attach';
import { symbolSizing } from './symbol-sizes';

const CITIES: DataRow[] = dataTable([
  { City: 'Austin', Lat: 30.27, Lon: -97.74, Visits: 120 },
  { City: 'Columbus', Lat: 39.96, Lon: -83, Visits: 60 },
  { City: 'Atlanta', Lat: 33.75, Lon: -84.39, Visits: 30 },
]).rows;

function mapIn(project: StudioProject): GeoMapSpec {
  const map = mapOf(project.spec);
  if (!map) throw new Error('Not a map');
  return map;
}

/** Each drawn symbol's radius by city, and the size key's circles, as OpenChart lays them out. */
function drawn(project: StudioProject) {
  const layout = compileGeoMap(structuredClone(mapIn(project)), { width: 800, height: 500 });
  return {
    radii: Object.fromEntries(layout.pointMarks.map((mark) => [String(mark.data.City), mark.r])),
    key: layout.pointSizeLegend?.circles.map(({ value, radius }) => ({ value, radius })) ?? [],
  };
}

/** r² / value for each entry, which is one number when area is proportional to value. */
const areaPerValue = (pairs: [number, number][]) => pairs.map(([r, v]) => (r * r) / v);

describe('a new symbol map', () => {
  const project = symbolMapOf(pastedTable(CITIES));

  it('sizes symbols from 0 to the largest value at 0 to 20 px', () => {
    expect(mapIn(project).points?.size).toEqual(sizedBy('Visits', 120));
    expect(symbolSizing(mapIn(project).points)).toBe('proportional');
  });

  it('draws each symbol with an area proportional to its value, and keys the same scale', () => {
    const { radii, key } = drawn(project);
    const ratios = areaPerValue([
      [radii.Austin ?? 0, 120],
      [radii.Columbus ?? 0, 60],
      [radii.Atlanta ?? 0, 30],
    ]);
    for (const ratio of ratios) expect(ratio / (ratios[0] ?? 1)).toBeCloseTo(1, 2);
    expect(radii.Austin).toBeCloseTo(20, 5);
    expect(key.length).toBeGreaterThan(1);
    for (const ratio of areaPerValue(key.map(({ radius, value }) => [radius, value])))
      expect(ratio / (ratios[0] ?? 1)).toBeCloseTo(1, 2);
  });

  it('keeps areas proportional to the largest drawn value after the rows change', () => {
    const fewer = applied(
      run(project, 'data.deleteRows', { rows: [project.source[0]?._rowId] }),
    ).project;
    expect(mapIn(fewer).points?.size).toEqual(sizedBy('Visits', 60));
    expect(drawn(fewer).radii.Columbus).toBeCloseTo(20, 5);
  });
});

describe('the smallest radius', () => {
  it('is a floor above 0 that keeps small values visible, and areas stop being proportional', () => {
    const floored = applied(
      run(symbolMapOf(pastedTable(CITIES)), 'map.setSymbols', { radius: [3, 20] }),
    ).project;
    expect(mapIn(floored).points?.size).toEqual(sizedBy('Visits', 120, [3, 20]));
    expect(symbolSizing(mapIn(floored).points)).toBe('floored');
  });
});

describe('a size column with negative values', () => {
  it('runs from the smallest value to the largest, the smallest at the smallest radius', () => {
    const rows = CITIES.map((row, index) => ({ ...row, Change: [12, -4, 3][index] ?? 0 }));
    const changed = applied(
      run(symbolMapOf(pastedTable(rows)), 'map.setSymbols', { sizeField: 'Change' }),
    ).project;
    expect(mapIn(changed).points?.size).toEqual({
      field: 'Change',
      type: 'quantitative',
      scale: { domain: [-4, 12], range: [0, 20] },
    });
    expect(symbolSizing(mapIn(changed).points)).toBe('signed');
    const { radii } = drawn(changed);
    expect([radii.Columbus, radii.Austin]).toEqual([0, 20]);
  });
});

describe('a symbol map saved before sizes were proportional', () => {
  const earlier = (() => {
    const map = mapIn(symbolMapOf(pastedTable(CITIES)));
    const size = { field: 'Visits', type: 'quantitative', scale: { range: [3, 20] } } as const;
    const saved = JSON.parse(serializeProject(symbolMapOf(pastedTable(CITIES))));
    saved.spec.points.size = size;
    return attachGeography(parseProject(JSON.stringify(saved)), {
      ...US_STATES,
      geo: { ...US_STATES.geo, ...map.geo },
    });
  })();

  it('keeps the range it stored and draws from the data’s smallest value to its largest', () => {
    expect(mapIn(earlier).points?.size).toEqual({
      field: 'Visits',
      type: 'quantitative',
      scale: { range: [3, 20] },
    });
    expect(symbolSizing(mapIn(earlier).points)).toBe('earlier');
    expect(drawn(earlier).radii.Atlanta).toBeCloseTo(3, 5);
  });

  it('gets the domain when the author next changes its radius', () => {
    const changed = applied(run(earlier, 'map.setSymbols', { radius: [0, 20] })).project;
    expect(mapIn(changed).points?.size).toEqual(sizedBy('Visits', 120));
  });
});
