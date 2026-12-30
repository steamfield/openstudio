/** A map's match report and data checks, read from its prepared rows against the loaded set. */
// The authored six-shape set and odd source cells pin the exact match reports and refusal branches.

import { describe, expect, it } from 'vitest';
import {
  choroplethProject,
  STATE_ROWS,
  topologyOf,
  US_COUNTIES,
  US_STATES,
} from '../../test/fixtures/map-geographies';
import {
  applied,
  CITY_DETAILS,
  mapIn,
  pastedTable,
  run,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { chartProject } from '../../test/generate/charts';
import { embedDocument } from '../embed-document';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '../export-options';
import { colorMeasureValues } from './colored-rows';
import { attachedGeographyOf, coverageSentence, mapDataOf } from './map-data';
import { withoutBundledGeometry } from './reference';

const PARTLY_MATCHED = {
  code: 'partly-matched',
  severity: 'warns',
  message: '4 of 6 places matched.',
  columns: ['State'],
  fixes: [{ kind: 'open-match-report' }],
};

describe('mapDataOf', () => {
  it('reuses prepared checks across attached and catalog boundaries when suggestions arrive', () => {
    const original = choroplethProject({
      rows: [
        { State: 'Texs', Rate: 7 },
        { State: 'Ohio', Rate: 4 },
      ],
    });
    const map = mapIn(original);
    // Bound the work by cells read, independent of machine speed. All three views read the same project.
    let reads = 0;
    const data = map.data.map((row) => ({
      ...row,
      get Rate() {
        reads++;
        return row.Rate;
      },
    }));
    const project = { ...original, spec: { ...map, data } };
    const initial = mapDataOf(project, attachedGeographyOf(project));
    expect(initial.report?.unmatched).toEqual([{ place: 'Texs', rows: 1 }]);
    expect(reads).toBeGreaterThan(0);
    reads = 0;
    expect(mapDataOf(project, attachedGeographyOf(project))).toEqual(initial);
    expect(mapDataOf(project, US_STATES, [])).toEqual({
      ...initial,
      report: { ...initial.report, unmatched: [{ place: 'Texs', rows: 1, near: ['48'] }] },
    });
    expect(mapDataOf(project, US_STATES).report?.unmatched).toEqual([{ place: 'Texs', rows: 1 }]);
    expect(reads).toBe(0);
  });

  it('uses the current boundary name even when two sets share the same shapes', () => {
    const original = choroplethProject({
      rows: [
        { State: 'Texs', Rate: 7 },
        { State: 'Ohio', Rate: 4 },
      ],
    });
    const project = { ...original, geography: undefined };
    const first = mapDataOf(project, US_STATES);
    const second = mapDataOf(project, { ...US_STATES, name: 'Districts' });
    expect([first.issues, second.issues]).toEqual(
      ['US states', 'Districts'].map((name) => [
        {
          code: 'no-place-column',
          severity: 'blocks',
          message: `No column matches ${name}. The closest is State, with 1 of 2 rows matched.`,
          columns: ['State'],
          fixes: [{ kind: 'choose-columns' }, { kind: 'change-geography' }],
        },
      ]),
    );
  });

  it('only asks for a parent state on two-part boundaries over the same county shapes', () => {
    const project = choroplethProject({
      set: US_COUNTIES,
      rows: [
        { State: 'Washington County', Rate: 7 },
        { State: 'Multnomah County', Rate: 4 },
      ],
    });
    const partial = { ...PARTLY_MATCHED, message: '1 of 2 places matched.' };
    expect(mapDataOf(project, { ...US_COUNTIES, keyParts: 1 }).issues).toEqual([partial]);
    expect(mapDataOf(project, US_COUNTIES).issues).toEqual([
      {
        code: 'county-needs-state',
        severity: 'blocks',
        message:
          'Counties like “Washington County” are in 2 states. Add a state column, or use 5-digit county codes (FIPS).',
        columns: ['State'],
        fixes: [{ kind: 'choose-columns' }],
      },
      partial,
    ]);
  });

  it('reports what matched and what did not, with the checks for the loaded set', () => {
    expect(mapDataOf(choroplethProject(), US_STATES)).toEqual({
      report: {
        regions: 6,
        matched: [
          { place: 'Alabama', featureId: '01', rows: 1 },
          { place: 'California', featureId: '06', rows: 1 },
          { place: 'Georgia', featureId: '13', rows: 1 },
          { place: 'Texas', featureId: '48', rows: 1 },
        ],
        unmatched: [
          { place: 'Washington DC', rows: 1 },
          { place: 'Puerto Rico', rows: 1 },
        ],
        ambiguous: [],
        duplicates: [],
        ignored: [],
      },
      issues: [PARTLY_MATCHED],
      coverage: { sourceRows: 6, matchedNames: 4, totalNames: 6, regionsWithValues: 4 },
    });
  });

  it('follows the project’s match: an ignored place is listed as ignored, not unmatched', () => {
    const project = choroplethProject({ match: { columns: ['State'], ignore: ['Puerto Rico'] } });

    expect(mapDataOf(project, US_STATES)).toEqual({
      report: {
        regions: 6,
        matched: [
          { place: 'Alabama', featureId: '01', rows: 1 },
          { place: 'California', featureId: '06', rows: 1 },
          { place: 'Georgia', featureId: '13', rows: 1 },
          { place: 'Texas', featureId: '48', rows: 1 },
        ],
        unmatched: [{ place: 'Washington DC', rows: 1 }],
        ambiguous: [],
        duplicates: [],
        ignored: ['Puerto Rico'],
      },
      issues: [{ ...PARTLY_MATCHED, message: '4 of 5 places matched.' }],
      coverage: { sourceRows: 6, matchedNames: 4, totalNames: 5, regionsWithValues: 4 },
    });
  });

  it('reads the measure from the map, so a number column read as text is reported', () => {
    const rows = STATE_ROWS.map(({ State, Rate }) => ({ State, Rate: `${Rate}%` }));
    const project = choroplethProject({ rows });

    expect(mapDataOf(project, US_STATES).issues).toEqual([
      {
        code: 'value-is-text',
        severity: 'blocks',
        message:
          'Rate is read as text, with cells like “2.9%”. Read it as a number to color by it.',
        columns: ['Rate'],
        fixes: [{ kind: 'go-to-data', column: 'Rate' }],
      },
      PARTLY_MATCHED,
    ]);
  });

  it('has no report before the set loads, and runs only the checks that need no set', () => {
    expect(mapDataOf(choroplethProject(), undefined)).toEqual({ report: undefined, issues: [] });
    const oneColumn = choroplethProject({
      rows: STATE_ROWS.map(({ State }) => ({ State })),
      measure: 'State',
    });
    expect(mapDataOf(oneColumn, undefined).issues.map(({ code }) => code)).toEqual([
      'too-few-columns',
    ]);
  });

  it('drops the match report and place checks once symbols move to coordinates, match kept', () => {
    // Hawaii is not in the loaded set, so on regions one place matches nothing.
    const honolulu = {
      ...CITY_DETAILS[0],
      City: 'Honolulu',
      State: 'Hawaii',
      Lat: 21.31,
      Lon: -157.86,
    };
    const table = pastedTable([...CITY_DETAILS, honolulu]);
    const regionMap = applied(
      run(symbolMapOf(table), 'map.setSymbols', { place: 'regions' }),
    ).project;
    const onRegions = mapDataOf(regionMap, US_STATES);
    expect(onRegions.report?.unmatched).toEqual([{ place: 'Hawaii', rows: 1 }]);
    expect(onRegions.issues.map(({ code }) => code)).toEqual(['partly-matched']);

    const coordinateMap = applied(
      run(regionMap, 'map.setSymbols', { place: 'coordinates' }),
    ).project;
    expect(coordinateMap.geography?.match).toEqual(regionMap.geography?.match);
    expect(mapDataOf(coordinateMap, US_STATES)).toEqual({ report: undefined, issues: [] });
  });

  it('has neither a report nor issues for a chart that is not a map', () => {
    expect(mapDataOf(chartProject('line', { refine: 0 }), US_STATES)).toEqual({
      report: undefined,
      issues: [],
    });
  });
});

describe('map coverage', () => {
  it('counts distinct matches separately from drawable values after assignment and aggregation', () => {
    const project = choroplethProject({
      rows: [
        { State: 'California', Rate: 120 },
        { State: 'Texs', Rate: 85 },
        { State: 'Ohio', Rate: 40 },
        { State: 'Ohio', Rate: 60 },
        { State: 'Alabama', Rate: 0 },
        { State: 'Georgia', Rate: null },
        { State: 'DC', Rate: 95 },
      ],
    });
    const assigned = applied(
      run(project, 'map.assignRegion', { place: 'Texs', featureId: '48' }),
    ).project;
    const summed = applied(
      run(assigned, 'data.setSummary', { groupby: ['State'], field: 'Rate', op: 'sum' }),
    ).project;
    expect(
      [project, assigned, summed].map((chart) => {
        const { coverage } = mapDataOf(chart, US_STATES);
        return coverage && coverageSentence(coverage);
      }),
    ).toEqual([
      '7 source rows. 5 of 6 names matched. 3 regions with values.',
      '7 source rows. 6 of 6 names matched. 4 regions with values.',
      '7 source rows. 6 of 6 names matched. 5 regions with values.',
    ]);
  });

  it('excludes every row of an alias collision and uses only the chosen measure', () => {
    const project = choroplethProject({
      rows: [
        { State: 'Texas', Rate: 21, Cost: 1 },
        { State: 'TX', Rate: 32, Cost: 2 },
        { State: 'Ohio', Rate: 12, Cost: null },
        { State: 'Alabama', Rate: 12, Cost: 0 },
      ],
      measure: 'Cost',
    });
    const { coverage } = mapDataOf(project, US_STATES);
    expect(coverage && coverageSentence(coverage)).toBe(
      '4 source rows. 4 of 4 names matched. 1 region with values.',
    );
  });

  it('counts any present category, including the empty category, as OpenChart does', () => {
    const project = choroplethProject({
      rows: [
        { State: 'Texas', Party: 'Red' },
        { State: 'Ohio', Party: null },
        { State: 'California', Party: '' },
      ],
      measure: 'Party',
    });
    const map = mapIn(project);
    const spec = {
      ...map,
      encoding: { ...map.encoding, color: { field: 'Party', type: 'nominal' as const } },
    };
    expect(mapDataOf({ ...project, spec }, US_STATES).coverage).toEqual({
      sourceRows: 3,
      matchedNames: 3,
      totalNames: 3,
      regionsWithValues: 2,
    });
  });

  it('reads numeric strings without interpreting blank cells, booleans or text as numbers', () => {
    const project = choroplethProject({
      rows: [
        { State: 'Texas', Rate: '0' },
        { State: 'Ohio', Rate: ' ' },
        { State: 'Alabama', Rate: false },
        { State: 'Georgia', Rate: '34%' },
        { State: 'California', Rate: '23.5' },
      ],
    });
    expect(colorMeasureValues(mapIn(project))).toEqual([0, 23.5]);
    expect(mapDataOf(project, US_STATES).coverage).toEqual({
      sourceRows: 5,
      matchedNames: 5,
      totalNames: 5,
      regionsWithValues: 2,
    });
  });

  it('separates blank rows from names that failed to match', () => {
    const project = choroplethProject({
      rows: [
        { State: 'Ohio', Rate: 1 },
        { State: 'Texas', Rate: 2 },
        { State: 'Alabma', Rate: 3 },
        { State: null, Rate: 4 },
        { State: '', Rate: 5 },
      ],
    });
    const { coverage, issues } = mapDataOf(project, US_STATES);
    expect(coverage && coverageSentence(coverage)).toBe(
      '5 source rows. 2 of 3 names matched. 2 regions with values.',
    );
    expect(issues).toEqual([
      { ...PARTLY_MATCHED, message: '2 of 3 places matched. 2 rows with no place.' },
    ]);
  });

  it('matches Puerto Rico without claiming a fill outside the projection', () => {
    const features = topologyOf(
      'states',
      [
        { id: '48', name: 'Texas', codes: ['TX'], at: [-99.8, 30.8] },
        { id: '72', name: 'Puerto Rico', codes: ['PR'], at: [-66.8, 18.2] },
      ],
      1,
    );
    const set = { ...US_STATES, geo: { ...US_STATES.geo, features } };
    const project = choroplethProject({
      set,
      rows: [
        { State: 'Texas', Rate: 7 },
        { State: 'Puerto Rico', Rate: 11 },
      ],
    });
    expect(mapDataOf(project, set).coverage).toEqual({
      sourceRows: 2,
      matchedNames: 2,
      totalNames: 2,
      regionsWithValues: 1,
    });
  });

  it('does not treat measurements at different times as simultaneous fills', () => {
    const project = choroplethProject({
      rows: [
        { State: 'Ohio', Year: 2023, Rate: 21 },
        { State: 'Ohio', Year: 2024, Rate: 46 },
      ],
    });
    const map = mapIn(project);
    const spec = {
      ...map,
      encoding: { ...map.encoding, time: { field: 'Year', type: 'ordinal' as const } },
    };
    const { coverage, issues } = mapDataOf({ ...project, spec }, US_STATES);
    expect({ coverage, issues }).toEqual({ coverage: undefined, issues: [] });
    expect(colorMeasureValues(spec)).toEqual([21, 46]);
  });

  it('reads the attached county or uploaded shapes and leaves a saved placeholder pending', () => {
    const project = choroplethProject({ set: US_COUNTIES });
    const loaded = attachedGeographyOf(project);
    const upload = attachedGeographyOf({
      ...project,
      geography: { source: { kind: 'embedded', name: 'Wards' } },
    });
    expect([loaded, upload, attachedGeographyOf(withoutBundledGeometry(project))]).toEqual([
      { id: 'us-counties', name: 'US counties', geo: US_COUNTIES.geo, keyParts: 2 },
      { name: 'Wards', geo: US_COUNTIES.geo, keyParts: 1 },
      undefined,
    ]);
  });
});

it.each(['choropleth', 'symbolMap'])(
  'leaves Puerto Rico out of the %s scale in the editor, image and embed',
  (type) => {
    const features = topologyOf(
      'states',
      [
        { id: '39', name: 'Ohio', codes: ['OH'], at: [-82, 40] },
        { id: '48', name: 'Texas', codes: ['TX'], at: [-99.8, 30.8] },
        { id: '72', name: 'Puerto Rico', codes: ['PR'], at: [-66.8, 18.2] },
      ],
      1,
    );
    const set = { ...US_STATES, geo: { ...US_STATES.geo, features } };
    const table = pastedTable([
      { State: 'Ohio', Rate: 3.1 },
      { State: 'Texas', Rate: 4.2 },
      { State: 'Puerto Rico', Rate: 20.1 },
    ]);
    const { project } = applied(
      run(table, 'chartType.choose', { type, geography: 'us-states' }, { 'us-states': set }),
    );
    expect(mapDataOf(project, set).issues).toEqual([
      {
        code: 'outside-projection',
        severity: 'warns',
        message:
          "2 of 3 places are drawn. Puerto Rico isn't on this map. Choose World countries to show US territories.",
        columns: ['State'],
        fixes: [{ kind: 'change-geography', geography: 'world-countries' }],
      },
    ]);
    for (const spec of [
      project.spec,
      imageSpec(project.spec, DEFAULT_IMAGE_OPTIONS),
      embedDocument(project, { runtime: 'runtime-hash', width: 640 }).spec,
    ]) {
      if (!('type' in spec) || spec.type !== 'map') throw new Error('Expected a map.');
      if (type === 'symbolMap') {
        expect(spec.points?.data.map((row) => row.Rate)).toEqual([3.1, 4.2]);
        expect(spec.points?.size?.scale?.domain).toEqual([0, 4.2]);
      } else {
        expect(spec.data.map((row) => [row.State, row['Region id']])).toEqual([
          ['Ohio', '39'],
          ['Texas', '48'],
          ['Puerto Rico', null],
        ]);
        expect(spec.encoding.color?.scale?.domain).toEqual([3.1, 4.2]);
      }
    }
  },
);
