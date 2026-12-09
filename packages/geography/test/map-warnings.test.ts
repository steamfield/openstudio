/**
 * The map warnings the render report shows, against the real bundled sets: the US territories
 * albersUsa leaves out are no news, symbols on regions whose places match nothing are, and a
 * symbol map keyed on its rows' identity raises no join warning. Maps are made the way an author
 * makes them: a pasted table, then `chartType.choose` through the real operation runner.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, type StudioProject } from '@openstudio/core/project';
import { shownMapWarnings } from '@openstudio/core/render-report/map-warnings';
import { renderReport } from '@openstudio/core/render-report/report';
import { mapOf } from '@openstudio/core/spec-kind';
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

/** A pasted table from CSV `lines`, header first. */
const pasted = (lines: string[]) => newChartFromText(lines.join('\n'));

/** Every state and DC by name with a made-up rate. */
const stateRates = pasted([
  'State,Rate',
  ...STATES_BY_NAME.filter(([, id]) => id !== '72').map(
    ([name], position) => `${name},${position}`,
  ),
]);

describe('regions the projection leaves out', () => {
  it('shows no warning for a US states choropleth, whose territories albersUsa leaves out', () => {
    expect(shownWarnings(chosen(stateRates, 'choropleth', 'us-states'))).toEqual([]);
  });

  it('shows only the counties without rows for a US counties choropleth, not the territories', () => {
    const counties = pasted([
      'FIPS,Rate',
      ...COUNTIES_BY_FIPS_AS_NUMBERS.filter(([fips]) => fips !== 72113 && fips !== 99999).map(
        ([fips], position) => `${fips},${position}`,
      ),
    ]);
    expect(shownWarnings(chosen(counties, 'choropleth', 'us-counties'))).toEqual([
      '3187 geo feature(s) have no matching data and will use neutral fill.',
    ]);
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
        ? { ...warning, context: { features: [...(warning.context?.features as []), 'Texas'] } }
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
  it('is reported once as ambiguous, not as a row matching nothing or a region without data', () => {
    // OpenChart 9.14 also counts the duplicated key's rows as matching no feature, and Ohio among
    // the 55 features without data, though both rows name Ohio. The 54 left are the 49 drawn states
    // and DC with no row and the 5 territories, as OpenChart counts them.
    const ohioTwice = pasted(['State,Rate', 'California,9.1', 'Ohio,7.3', 'Ohio,6.1']);
    expect(shownWarnings(chosen(ohioTwice, 'choropleth', 'us-states'))).toEqual([
      '1 duplicate map key(s) are ambiguous and will use neutral fill. Filter or aggregate to one observation per feature.',
      '54 geo feature(s) have no matching data and will use neutral fill.',
    ]);
  });
});

describe('symbols on regions whose places match nothing', () => {
  it('names the places that are not drawn', () => {
    const visits = pasted(['State,Visits', 'Texas,5', 'Ohio,4', 'Atlantis,3', 'Narnia,2']);
    expect(shownWarnings(chosen(visits, 'symbolMap', 'us-states'))).toEqual([
      '2 places match no region and are not drawn: Atlantis, Narnia.',
    ]);
  });

  it('names the first five and counts the rest', () => {
    const made = ['Atlantis', 'Narnia', 'Oz', 'Gondor', 'Lilliput', 'Utopia', 'Erewhon'];
    const visits = pasted(['State,Visits', 'Texas,9', ...made.map((place) => `${place},1`)]);
    expect(shownWarnings(chosen(visits, 'symbolMap', 'us-states'))).toEqual([
      '7 places match no region and are not drawn: Atlantis, Narnia, Oz, Gondor, Lilliput and 2 more.',
    ]);
  });
});

it('keys a symbol map from a table with no row ids on generated ids and warns of nothing', () => {
  const table = parseProject(
    JSON.stringify({
      type: 'table',
      data: [
        { City: 'Austin', Lat: 30.27, Lon: -97.74, V: 1 },
        { City: 'Round Rock', Lat: 30.27, Lon: -97.68, V: 2 },
        { City: 'Waco', Lat: 31.55, Lon: -97.15, V: 3 },
      ],
      columns: [{ key: 'City' }, { key: 'Lat' }, { key: 'Lon' }, { key: 'V' }],
    }),
  );
  const symbols = chosen(table, 'symbolMap', 'us-states');
  expect(symbols.sourceKey).toBe('_rowId');
  expect(symbols.source.map((row) => row._rowId)).toEqual(['row-1', 'row-2', 'row-3']);
  expect(mapOf(symbols.spec)?.encoding.key).toEqual({ field: '_rowId', type: 'nominal' });
  expect(shownWarnings(symbols)).toEqual([]);
});
