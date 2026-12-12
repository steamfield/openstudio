/** A map's match report and data checks, read from its prepared rows against the loaded set. */
// The authored six-shape set and odd source cells pin the exact match reports and refusal branches.
import {
  choroplethProject,
  STATE_ROWS,
  US_STATES,
} from '@openstudio/core/test/fixtures/map-geographies';
import {
  applied,
  CITY_DETAILS,
  pastedTable,
  run,
  symbolMapOf,
} from '@openstudio/core/test/fixtures/symbol-map-tables';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { describe, expect, it } from 'vitest';
import { mapDataOf } from './map-data';

const PARTLY_MATCHED = {
  code: 'partly-matched',
  severity: 'warns',
  message: '4 of 6 places matched.',
  columns: ['State'],
  fixes: [{ kind: 'open-match-report' }],
};

describe('mapDataOf', () => {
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
