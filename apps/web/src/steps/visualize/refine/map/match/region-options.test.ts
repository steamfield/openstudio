/**
 * The region list an unmatched place offers, built from the real bundled sets as the Match
 * section builds it (`ReportLists` and `UnmatchedGroup`): every region, marked when another row
 * has it, the place's own state first, ranked for the typed text with the matcher's folding. The
 * pressing and choosing are `MatchSection.browser.test.tsx`; paging a long group is `shownCount`.
 */

import { featureIndex } from '@openstudio/core/geography/feature-index';
import { nameKey } from '@openstudio/core/geography/name-key';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { loadGeography } from '@openstudio/geography/load';
import { describe, expect, it } from 'vitest';
import { rankOptions } from '../../../../../ui/option-rank';
import { ownStateFirst, regionOptions, shownCount, withTaken } from './region-options';

/**
 * The list for `place` after typing `query`, each region as the list shows it: its name, then
 * its meta when it has one ("Washington County OR · 41067").
 */
async function listFor(
  id: BundledGeographyId,
  place: string,
  query: string,
  taken: readonly string[] = [],
): Promise<string[]> {
  const geography = await loadGeography(id);
  const index = featureIndex(geography.geo);
  const options = withTaken(regionOptions(geography, index), new Set(taken));
  return rankOptions(ownStateFirst(options, place, index, geography.keyParts), query, nameKey).map(
    ({ label, meta }) => (meta ? `${label} ${meta}` : label),
  );
}

describe('the region list for an unmatched place', () => {
  it('puts names that start with the typed text first, then words that do, then the rest', async () => {
    expect(await listFor('us-states', 'Narnia', 'Wa')).toEqual([
      'Washington',
      'Delaware',
      'Hawaii',
      'Iowa',
    ]);
    expect(await listFor('us-states', 'Narnia', 'is')).toEqual([
      'Commonwealth of the Northern Mariana Islands',
      'Rhode Island',
      'United States Virgin Islands',
      'District of Columbia',
      'Illinois',
      'Louisiana',
      'Mississippi',
      'Missouri',
      'Wisconsin',
    ]);
  });

  it('finds a region by its codes', async () => {
    expect(await listFor('us-states', 'Narnia', '53')).toEqual(['Washington']);
    expect(await listFor('us-states', 'Narnia', 'WA')).toEqual([
      'Washington',
      'Delaware',
      'Hawaii',
      'Iowa',
    ]);
  });

  it('marks a region another row has', async () => {
    expect(await listFor('us-states', 'Narnia', 'Te', ['48'])).toEqual([
      'Tennessee',
      'Texas has a row',
      'United States Virgin Islands',
    ]);
  });

  it('finds a name with accents typed without them, in any case', async () => {
    expect(await listFor('world-countries', 'Atlantis', 'COTE')).toEqual(["Côte d'Ivoire"]);
  });

  it('puts the place’s own state first among counties and finds a county by its state’s name or code', async () => {
    const place = 'Washingtn County, Oregon';
    expect((await listFor('us-counties', place, 'Washington')).slice(0, 5)).toEqual([
      'Washington County OR · 41067',
      'Washington County AL · 01129',
      'Washington County AR · 05143',
      'Washington County CO · 08121',
      'Washington County FL · 12133',
    ]);
    // Pend Oreille is in Washington, and its name has a word that starts with "or".
    expect(await listFor('us-counties', place, 'Washington OR')).toEqual([
      'Washington County OR · 41067',
      'Pend Oreille County WA · 53051',
    ]);
    expect(await listFor('us-counties', place, 'Washington Oregon')).toEqual([
      'Washington County OR · 41067',
    ]);
  });

  it('keeps A to Z by state for a county place with no state part', async () => {
    expect((await listFor('us-counties', 'Washingtn County', 'Washington')).slice(0, 3)).toEqual([
      'Washington County AL · 01129',
      'Washington County AR · 05143',
      'Washington County CO · 08121',
    ]);
  });
});

describe('shownCount', () => {
  it.each([
    { total: 120, pages: 0, shown: 3 },
    { total: 120, pages: 1, shown: 53 },
    { total: 120, pages: 2, shown: 103 },
    { total: 120, pages: 3, shown: 120 },
    { total: 3000, pages: 1, shown: 53 },
  ])('shows $shown of $total after $pages presses of Show more', ({ total, pages, shown }) => {
    expect(shownCount(total, pages)).toBe(shown);
  });

  it.each([
    { total: 3, pages: 0, shown: 3 },
    { total: 4, pages: 0, shown: 4 },
    { total: 5, pages: 0, shown: 3 },
    { total: 54, pages: 1, shown: 54 },
    { total: 55, pages: 1, shown: 53 },
  ])('never leaves one place behind a Show more: $shown of $total', ({ total, pages, shown }) => {
    expect(shownCount(total, pages)).toBe(shown);
  });
});
