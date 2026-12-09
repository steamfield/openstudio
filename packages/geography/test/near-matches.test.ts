/**
 * Near matches on the real bundled sets: the places an author types wrong get the region they
 * meant, a place that is a real name in another set gets none, and a county table with thousands
 * of misspelled rows is searched fast enough to run on every edit.
 */
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { matchRegions } from '@openstudio/core/geography/match';
import { withNearMatches } from '@openstudio/core/geography/near-matches';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type FeatureIndex,
} from '@openstudio/core/geography/types';
import { describe, expect, it } from 'vitest';
import { loadGeography } from '../src/load';
import { loadNamesIndex } from '../src/names-index';

/** The set's matching index and the other sets' name indexes, as the editor passes them. */
async function setAndOthers(id: BundledGeographyId) {
  const index = featureIndex((await loadGeography(id)).geo);
  const otherIds = BUNDLED_GEOGRAPHY_IDS.filter((other) => other !== id);
  const others: FeatureIndex[] = await Promise.all(otherIds.map(loadNamesIndex));
  return { index, others };
}

/** The names of the near matches each place gets on the set `id`, in the order offered. */
async function nearNames(id: BundledGeographyId, places: string[]) {
  const { index, others } = await setAndOthers(id);
  const names = new Map(index.features.map((feature) => [feature.id, feature.name]));
  const match = { columns: ['Place'] };
  const rows = places.map((Place) => ({ Place }));
  const { unmatched } = withNearMatches(
    matchRegions(rows, match, index).report,
    match,
    index,
    others,
  );
  return Object.fromEntries(
    unmatched.map(({ place, near = [] }) => [place, near.map((id) => names.get(id))]),
  );
}

describe('near matches on the bundled sets', () => {
  it('offers the countries a misspelling means, and none for a real name elsewhere', async () => {
    expect(
      await nearNames('world-countries', ['Nambia', 'Austrlia', 'Irland', 'Columbia', 'Narnia']),
    ).toEqual({
      Nambia: ['Namibia'],
      Austrlia: ['Australia', 'Austria'],
      Irland: ['Ireland'],
      // Columbia is a real US county name and Colombia's misspelling; it gets nothing rather than a guess.
      Columbia: [],
      Narnia: [],
    });
  });

  it('offers the states a misspelling means, and none for a country or a total row', async () => {
    expect(
      await nearNames('us-states', [
        'Pennsylvnia',
        'Alabma',
        'W. Virginia',
        'Somalia',
        'United States',
      ]),
    ).toEqual({
      Pennsylvnia: ['Pennsylvania'],
      Alabma: ['Alabama'],
      'W. Virginia': ['West Virginia', 'Virginia'],
      Somalia: [],
      'United States': [],
    });
  });

  it('offers nothing on Europe for a country outside it', async () => {
    expect(await nearNames('europe-countries', ['Australia', 'Austira'])).toEqual({
      Australia: [],
      Austira: ['Austria'],
    });
  });

  it('searches 3,000 misspelled counties, named without their state, fast enough for every edit', async () => {
    const { index } = await setAndOthers('us-counties');
    const rows = index.features.slice(0, 3000).map((feature) => ({ County: `${feature.name}q` }));
    const match = { columns: ['County'] };
    const { report } = matchRegions(rows, match, index);
    // Without a state many county names repeat, so the 3,000 rows are 1,864 distinct places.
    expect(report.unmatched).toHaveLength(1864);

    const started = performance.now();
    withNearMatches(report, match, index);
    const took = performance.now() - started;

    // About 50 ms on a laptop, where the search inside matchRegions took 415 ms; the bound leaves
    // room for a slow CI runner but not for that search.
    expect(took).toBeLessThan(250);
  });
});
