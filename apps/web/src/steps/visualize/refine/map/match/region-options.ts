/**
 * The regions an author can match a place to, as the region Combobox and the "Use {region}"
 * buttons show them, and how a group shows a long list a page at a time. Pure.
 */
import type { FeatureIndex, LoadedGeography } from '@openstudio/core/geography/types';
import type { ComboboxOption } from '../../../../../ui';
import { foldText } from '../../../../../ui/option-rank';

/** How many places a group shows before "Show N more". */
export const FIRST_SHOWN = 3;
/** How many more places each "Show N more" press adds, so a long list never renders at once. */
export const PAGE = 50;
/** The note on a region another row already matches, so the author sees it before pressing. */
export const TAKEN_NOTE = 'has a row';

/** A region as the list shows it, with the parent region it sits in for a two-part set. */
export interface RegionOption extends ComboboxOption<string> {
  /** The parent region's postal code ("OR"), for a county; sorts same-named regions. */
  parentCode?: string;
}

/** What the boundaries say about a county's state: its name and postal code. */
interface ParentOf {
  name: string;
  code: string | undefined;
}

const POSTAL_CODE = /^[A-Z]{2}$/;

/** The part of a TopoJSON topology the parents are read from. */
interface TopologyObjects {
  objects?: Record<
    string,
    { type?: string; geometries?: { id?: string | number; properties?: unknown }[] }
  >;
}

/**
 * Each region's parent from the terms the set's boundaries carry (`parentTerms`: the state's
 * name, then its codes and aliases), by region id. Empty for a set without parents.
 */
function parentsOf(geography: LoadedGeography): ReadonlyMap<string, ParentOf> {
  const { features, objectKey } = geography.geo;
  const parents = new Map<string, ParentOf>();
  const topology = features as TopologyObjects | undefined;
  const collection = objectKey === undefined ? undefined : topology?.objects?.[objectKey];
  if (collection?.type !== 'GeometryCollection') return parents;
  for (const geometry of collection.geometries ?? []) {
    const terms = (geometry.properties as { parentTerms?: unknown } | undefined)?.parentTerms;
    if (geometry.id === undefined || !Array.isArray(terms) || typeof terms[0] !== 'string')
      continue;
    const code = terms.find(
      (term): term is string => typeof term === 'string' && POSTAL_CODE.test(term),
    );
    parents.set(String(geometry.id), { name: terms[0], code });
  }
  return parents;
}

/**
 * Every region of `geography` by the name the report shows for it, A to Z, found by its codes too
 * ("53" or "WA" finds Washington). For a set whose places need two parts, each region's meta is
 * its state's postal code then its own code ("OR · 41067"), same-named regions sort by state, and
 * the state's name and codes find it too ("Washington Oregon", "Washington OR"). Regions whose own
 * place was left off the map stay listed and choosable.
 */
export function regionOptions(geography: LoadedGeography, index: FeatureIndex): RegionOption[] {
  const twoPart = geography.keyParts === 2;
  const parents = twoPart ? parentsOf(geography) : new Map<string, ParentOf>();
  return index.features
    .map(({ id, name }): RegionOption => {
      const parent = parents.get(id);
      if (!twoPart) return { value: id, label: name, keywords: index.codes(id) };
      const parentCode = parent?.code;
      return {
        value: id,
        label: name,
        keywords: [
          ...index.codes(id),
          ...(parent ? [parent.name] : []),
          ...(parentCode ? [parentCode] : []),
        ],
        meta: parentCode ? `${parentCode} · ${id}` : id,
        ...(parentCode && { parentCode }),
      };
    })
    .sort(
      (a, b) =>
        a.label.localeCompare(b.label, 'en') ||
        (a.parentCode ?? '').localeCompare(b.parentCode ?? '', 'en'),
    );
}

/** `option` marked as a region another row already has, after any meta it shows. */
function markedTaken(option: RegionOption): RegionOption {
  return { ...option, meta: option.meta ? `${option.meta} · ${TAKEN_NOTE}` : TAKEN_NOTE };
}

/** The options with each region in `taken` (regions other rows match) marked "has a row". */
export function withTaken(
  options: readonly RegionOption[],
  taken: ReadonlySet<string>,
): RegionOption[] {
  return options.map((option) => (taken.has(option.value) ? markedTaken(option) : option));
}

/**
 * The options for one place of a two-part set, its own state's regions first and each part A to Z:
 * a place written "Washingtn County, Oregon" lists Oregon's Washington County before the others.
 * A place with no state part, or of a one-part set, keeps the order given.
 */
export function ownStateFirst(
  options: readonly RegionOption[],
  place: string,
  index: FeatureIndex,
  keyParts: 1 | 2,
): readonly RegionOption[] {
  const split = place.lastIndexOf(', ');
  if (keyParts !== 2 || split === -1) return options;
  const state = place.slice(split + 2);
  const inState = new Set(index.named(state).map(({ id }) => id));
  if (inState.size === 0) return options;
  return [
    ...options.filter(({ value }) => inState.has(value)),
    ...options.filter(({ value }) => !inState.has(value)),
  ];
}

/** The places whose text holds `query`, compared folded as the region list does; all for none. */
export function placesMatching<T extends { place: string }>(places: readonly T[], query: string) {
  const needle = foldText(query.trim());
  if (needle === '') return places;
  return places.filter(({ place }) => foldText(place).includes(needle));
}

/**
 * How many of `total` places show after `pages` presses of "Show N more": the first few, then a
 * page more each time, and never all but one, so no list ends in "Show 1 more".
 */
export function shownCount(total: number, pages: number): number {
  const shown = FIRST_SHOWN + pages * PAGE;
  return shown + 1 >= total ? total : shown;
}
