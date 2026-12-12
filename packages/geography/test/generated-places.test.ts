import { featureIndex } from '@openstudio/core/geography/feature-index';
import { matchRegions } from '@openstudio/core/geography/match';
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';
import { chartFixture } from '@openstudio/core/test/generate/charts';
import { COUNTY_PLACES, STATE_PLACES } from '@openstudio/core/test/generate/places-us';
import { COUNTRY_PLACES } from '@openstudio/core/test/generate/places-world';
import { type PlaceStyle, placesTable } from '@openstudio/core/test/generate/tables-places';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { loadGeography } from '../src/load';

/**
 * The fixture generator's places (`packages/core/test/generate`) stand in for the bundled sets in
 * core tests, which may not import this package. These tests hold them to the real sets: every
 * place the generator can write finds the region with the id and name the generator gives it.
 */

const SETS: readonly BundledGeographyId[] = [
  'us-states',
  'us-counties',
  'world-countries',
  'europe-countries',
];
const STYLES: readonly PlaceStyle[] = ['name', 'code', 'id'];

/** What the generator says each set's regions are: id and name, in table order. */
const EXPECTED: Record<BundledGeographyId, { id: string; name: string }[]> = {
  'us-states': STATE_PLACES.map(({ fips, name }) => ({ id: fips, name })),
  'us-counties': COUNTY_PLACES.map(({ fips, name }) => ({ id: fips, name })),
  'world-countries': COUNTRY_PLACES.map(({ id, name }) => ({ id, name })),
  'europe-countries': COUNTRY_PLACES.filter(({ europe }) => europe).map(({ id, name }) => ({
    id,
    name,
  })),
};

/** The real set's regions by feature id, with the name each carries. */
function regionNames(loaded: LoadedGeography): Map<string, string> {
  const topology = loaded.geo.features as Topology;
  const { features } = feature(topology, topology.objects[loaded.geo.objectKey as string]) as {
    features: { id?: string | number; properties: { name?: string } }[];
  };
  return new Map(features.map((item) => [String(item.id), String(item.properties.name)]));
}

describe.each(SETS)('generated places of %s', (geography) => {
  it('are regions of the real set, with the id and name the generator gives them', async () => {
    const names = regionNames(await loadGeography(geography));
    expect(EXPECTED[geography].map(({ id }) => [id, names.get(id)])).toEqual(
      EXPECTED[geography].map(({ id, name }) => [id, name]),
    );
  });

  it.each(STYLES)('written as %s, every place matches its own region', async (place) => {
    const loaded = await loadGeography(geography);
    const table = placesTable({ geography, place });
    const { keys, report } = matchRegions(
      table.rows,
      { columns: table.place?.columns ?? [] },
      featureIndex(loaded.geo),
    );
    expect(keys).toEqual(EXPECTED[geography].map(({ id }) => id));
    expect(report.unmatched).toEqual([]);
    expect(report.ambiguous).toEqual([]);
  });

  it('are matched in full by the choropleth the chart layer builds', async () => {
    const loaded = await loadGeography(geography);
    const { project } = chartFixture('choropleth', { geography });
    const { keys } = matchRegions(
      project.source,
      project.geography?.match ?? { columns: [] },
      featureIndex(loaded.geo),
    );
    expect(keys).toEqual(EXPECTED[geography].map(({ id }) => id));
  });
});

describe('generated counties', () => {
  it('sit in the state the generator gives them', async () => {
    const loaded = await loadGeography('us-counties');
    const topology = loaded.geo.features as Topology;
    const { features } = feature(topology, topology.objects[loaded.geo.objectKey as string]) as {
      features: { id?: string | number; properties: { parent?: string } }[];
    };
    const parents = new Map(features.map((item) => [String(item.id), item.properties.parent]));
    expect(COUNTY_PLACES.map(({ fips }) => [fips, parents.get(fips)])).toEqual(
      COUNTY_PLACES.map(({ fips, stateFips }) => [fips, stateFips]),
    );
  });
});
