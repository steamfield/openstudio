/**
 * The map warnings the render report shows, against the real bundled sets: the US territories
 * albersUsa leaves out are no news, symbols on regions whose places match nothing are, and a
 * symbol map keyed on its rows' identity raises no join warning. Maps are made the way an author
 * makes them: a pasted table, then `chartType.choose` through the real operation runner.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { mapDataOf } from '@openstudio/core/geography/map-data';
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { shownMapWarnings } from '@openstudio/core/render-report/map-warnings';
import { renderReport } from '@openstudio/core/render-report/report';
import { mapOf } from '@openstudio/core/spec-kind';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable, tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadGeography } from '../src/load';
import { COUNTIES_BY_FIPS_AS_NUMBERS } from './fixtures/us-county-places';
import { STATES_BY_NAME } from './fixtures/us-state-places';

const loaded = new Map<BundledGeographyId, LoadedGeography>();

beforeAll(async () => {
  for (const id of ['us-states', 'us-counties'] as const) loaded.set(id, await loadGeography(id));
});

/** `project` as the chart type `type` on the set `geography`, through the real operation. */
function chosen(project: StudioProject, type: string, geography: BundledGeographyId) {
  let ids = 0;
  const result = applyOperation(
    project,
    { name: 'chartType.choose', input: { type, geography } },
    { now: () => 0, newId: () => `row-${++ids}`, geography: (id) => loaded.get(id) },
  );
  if (!result.ok) throw new Error(`${result.reason}: ${result.message}`);
  return result.project;
}

/** The map warnings the render report shows for `project` at chart size. */
function shownWarnings(project: StudioProject): string[] | undefined {
  const report = renderReport(project, [{ id: 'chart', width: 640, height: 400 }]);
  if (report.failure) throw new Error(report.failure.message);
  return report.sizes[0]?.map?.warnings;
}

/** OpenChart's raw messages before Studio reports match problems once, across all sizes. */
function rawWarnings(project: StudioProject) {
  const map = mapOf(project.spec) as GeoMapSpec;
  const { warnings } = compileGeoMap(structuredClone(map), { width: 640, height: 400 });
  return warnings.map(({ message }) => message);
}

/** Every state and DC by name with a pinned rate. */
const stateRates = pastedProject(
  dataTable(
    STATES_BY_NAME.filter(([, id]) => id !== '72').map(([State], Rate) => ({ State, Rate })),
  ),
);

describe('regions the projection leaves out', () => {
  it('shows no warning for a US states choropleth, whose territories albersUsa leaves out', () => {
    expect(shownWarnings(chosen(stateRates, 'choropleth', 'us-states'))).toEqual([]);
  });

  it('accepts partial US county coverage while OpenChart reports the unused background', () => {
    const counties = pastedProject(
      dataTable(
        COUNTIES_BY_FIPS_AS_NUMBERS.filter(([fips]) => fips !== 72113 && fips !== 99999).map(
          ([FIPS], Rate) => ({ FIPS, Rate }),
        ),
      ),
    );
    const project = chosen(counties, 'choropleth', 'us-counties');
    // Use the same compile for both sides of the comparison. Drawing all 3,142 counties
    // a second time in renderReport put this case over the test budget on CI.
    const map = mapOf(project.spec) as GeoMapSpec;
    const { warnings } = compileGeoMap(structuredClone(map), { width: 640, height: 400 });
    expect(warnings.map(({ message }) => message)).toContain(
      '3187 geo feature(s) have no matching data and will use neutral fill.',
    );
    expect(shownMapWarnings(map, warnings, project.geography)).toEqual([]);
    expect(mapDataOf(project, loaded.get('us-counties')).issues).toEqual([]);
  });

  /** A US states choropleth's spec and the warnings OpenChart raises for it. */
  function compiledStates() {
    const map = mapOf(chosen(stateRates, 'choropleth', 'us-states').spec) as GeoMapSpec;
    const { warnings } = compileGeoMap(structuredClone(map), { width: 640, height: 400 });
    return { map, warnings };
  }

  it('keeps the warning for the same boundaries uploaded rather than bundled', () => {
    const { map, warnings } = compiledStates();
    expect(shownMapWarnings(map, warnings, { source: { kind: 'embedded' } })).toEqual([
      '5 geo feature(s) have no matching data and will use neutral fill.',
      '5 feature(s) project to null and were dropped: American Samoa, Guam, Commonwealth of the Northern Mariana Islands, Puerto Rico, United States Virgin Islands. This is common with albersUsa which excludes territories (PR, GU, VI, AS, MP). If your data includes these, consider using projection: "mercator" or "equalEarth".',
    ]);
  });

  it('keeps the warning when a state the projection draws fails to project too', () => {
    const { map, warnings } = compiledStates();
    // The engine's real drop of the five territories, with one more: six is more than the set
    // leaves out on purpose.
    const withTexas = warnings.map((warning) =>
      warning.code === 'NULL_PROJECTION'
        ? {
            ...warning,
            context: { features: [...((warning.context?.features ?? []) as []), 'Texas'] },
          }
        : warning,
    );
    expect(withTexas.find(({ code }) => code === 'NULL_PROJECTION')?.context?.features).toEqual([
      'American Samoa',
      'Guam',
      'Commonwealth of the Northern Mariana Islands',
      'Puerto Rico',
      'United States Virgin Islands',
      'Texas',
    ]);
    const geography = { source: { kind: 'bundled', id: 'us-states' } } as const;
    expect(shownMapWarnings(map, withTexas, geography)).toEqual([
      withTexas.find(({ code }) => code === 'NULL_PROJECTION')?.message,
    ]);
  });
});

describe('a region with two rows', () => {
  it('identifies Ohio once in the match report and leaves repeated warnings out of each size', () => {
    // Since OpenChart 9.15 (tryopendata/openchart#205) a duplicated key is reported only as a
    // duplicate, so Ohio is not among the features without data. The 54 are the 49 drawn states
    // and DC with no row and the 5 territories, as OpenChart counts them.
    const ohioTwice = pastedProject(
      dataTable([
        { State: 'California', Rate: 9.1 },
        { State: 'Ohio', Rate: 7.3 },
        { State: 'Ohio', Rate: 6.1 },
      ]),
    );
    const project = chosen(ohioTwice, 'choropleth', 'us-states');
    expect(rawWarnings(project)).toEqual([
      '1 duplicate map key(s) are ambiguous and will use neutral fill. Filter or aggregate to one observation per feature.',
      '54 geo feature(s) have no matching data and will use neutral fill.',
      '5 feature(s) project to null and were dropped: American Samoa, Guam, Commonwealth of the Northern Mariana Islands, Puerto Rico, United States Virgin Islands. This is common with albersUsa which excludes territories (PR, GU, VI, AS, MP). If your data includes these, consider using projection: "mercator" or "equalEarth".',
    ]);
    expect(shownWarnings(project)).toEqual([]);
    expect(mapDataOf(project, loaded.get('us-states')).issues).toEqual([
      {
        code: 'duplicate-region',
        severity: 'warns',
        message: '2 rows match Ohio. A region needs one row to show a value.',
        columns: ['State'],
        fixes: [{ kind: 'open-match-report' }],
      },
    ]);
  });
});

describe('symbols on regions whose places match nothing', () => {
  it('names the places that are not drawn', () => {
    const visits = pastedProject(
      dataTable([
        { State: 'Texas', Visits: 5 },
        { State: 'Ohio', Visits: 4 },
        { State: 'Atlantis', Visits: 3 },
        { State: 'Narnia', Visits: 2 },
      ]),
    );
    expect(shownWarnings(chosen(visits, 'symbolMap', 'us-states'))).toEqual([
      '2 places match no region and are not drawn: Atlantis, Narnia.',
    ]);
  });

  it('names the first five and counts the rest', () => {
    const made = ['Atlantis', 'Narnia', 'Oz', 'Gondor', 'Lilliput', 'Utopia', 'Erewhon'];
    const visits = pastedProject(
      dataTable([{ State: 'Texas', Visits: 9 }, ...made.map((State) => ({ State, Visits: 1 }))]),
    );
    expect(shownWarnings(chosen(visits, 'symbolMap', 'us-states'))).toEqual([
      '7 places match no region and are not drawn: Atlantis, Narnia, Oz, Gondor, Lilliput and 2 more.',
    ]);
  });
});

it('keys a symbol map from a table with no row ids on generated ids and warns of nothing', () => {
  const table = newProject(
    tableSpec([
      { City: 'Austin', Lat: 30.27, Lon: -97.74, V: 1 },
      { City: 'Round Rock', Lat: 30.27, Lon: -97.68, V: 2 },
      { City: 'Waco', Lat: 31.55, Lon: -97.15, V: 3 },
    ]),
  );
  const symbols = chosen(table, 'symbolMap', 'us-states');
  expect(symbols.sourceKey).toBe('_rowId');
  expect(symbols.source.map((row) => row._rowId)).toEqual(['row-1', 'row-2', 'row-3']);
  expect(mapOf(symbols.spec)?.encoding.key).toEqual({ field: '_rowId', type: 'nominal' });
  expect(shownWarnings(symbols)).toEqual([]);
});
