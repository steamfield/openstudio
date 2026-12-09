/**
 * The regions an author can match a place to, as the region Combobox lists them, and how a group
 * shows a long list a page at a time. Pure.
 */
import { featureIndex } from '@openstudio/core/geography/feature-index';
import type { LoadedGeography } from '@openstudio/core/geography/types';
import type { ComboboxOption } from '../../../../../ui';

/** How many places a group shows before "Show N more". */
export const FIRST_SHOWN = 3;
/** How many more places each "Show N more" press adds, so a long list never renders at once. */
export const PAGE = 50;

/**
 * Every region of `geography` by the name the report shows for it, A to Z, found by its codes too
 * ("53" or "WA" finds Washington). For a set whose places need two parts, each region's code is
 * its meta, so the 30 regions named "Washington County" can be told apart. Regions whose own place
 * was left off the map stay listed and choosable.
 */
export function regionOptions(geography: LoadedGeography): ComboboxOption<string>[] {
  const showsCode = geography.keyParts === 2;
  const index = featureIndex(geography.geo);
  return [...index.features]
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
    .map(({ id, name }) => ({
      value: id,
      label: name,
      keywords: index.codes(id),
      ...(showsCode && { meta: id }),
    }));
}

/** The name the report shows for each region id of `geography`. */
export function regionNames(geography: LoadedGeography): ReadonlyMap<string, string> {
  return new Map(featureIndex(geography.geo).features.map(({ id, name }) => [id, name]));
}

/** The places whose text holds `query`, ignoring case; all of them for an empty query. */
export function placesMatching<T extends { place: string }>(places: readonly T[], query: string) {
  const needle = query.trim().toLocaleLowerCase('en');
  if (needle === '') return places;
  return places.filter(({ place }) => place.toLocaleLowerCase('en').includes(needle));
}

/** How many of `total` places show after `pages` presses of "Show N more". */
export function shownCount(total: number, pages: number): number {
  return Math.min(total, FIRST_SHOWN + pages * PAGE);
}
