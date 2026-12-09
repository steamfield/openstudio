/**
 * Finds the region an author or agent means by what they wrote: a region id, or a name, code or
 * alias the set's matcher reads, with a two-part set's "name, parent" form. Pure.
 */
import { PARENT_SEPARATOR } from './match';
import { searchNearMatches } from './near-match-search';
import type { FeatureIndex } from './types';

/** A region as a refusal lists it. */
export interface NamedRegion {
  id: string;
  name: string;
}

/** What `lookupRegion` found: one region, several, or none. */
export type RegionLookup =
  | { kind: 'found'; id: string }
  | { kind: 'several'; candidates: NamedRegion[] }
  | { kind: 'none' };

/** The ids `text` names by the matcher's own lookup, trying "name, parent" when the whole fails. */
function idsNamed(index: FeatureIndex, text: string): readonly string[] {
  const whole = index.lookup(text);
  if (whole.length > 0) return whole;
  const at = text.lastIndexOf(PARENT_SEPARATOR);
  if (at < 0) return whole;
  return index.lookup(text.slice(0, at), text.slice(at + PARENT_SEPARATOR.length));
}

/**
 * The region `text` names in `index`: the region whose id it is, else the regions whose name,
 * code or alias it is. Several regions answer to a bare name such as a county's ("Washington").
 */
export function lookupRegion(index: FeatureIndex, text: string): RegionLookup {
  if (index.features.some(({ id }) => id === text)) return { kind: 'found', id: text };
  const ids = [...new Set(idsNamed(index, text))];
  const [only] = ids;
  if (only !== undefined && ids.length === 1) return { kind: 'found', id: only };
  if (ids.length === 0) return { kind: 'none' };
  const names = new Map(index.features.map(({ id, name }) => [id, name]));
  return { kind: 'several', candidates: ids.map((id) => ({ id, name: names.get(id) ?? id })) };
}

/**
 * A region to show as an example of what `index` accepts in place of `text`: the region `text`
 * most likely meant, else the set's first. Undefined for a set with no regions.
 */
export function exampleRegion(index: FeatureIndex, text: string): NamedRegion | undefined {
  const [likely] = searchNearMatches(text, index.named());
  return index.features.find(({ id }) => id === likely) ?? index.features[0];
}

/** `region` as a sentence names it for an agent: "Texas (48)". */
export function regionWithId({ id, name }: NamedRegion): string {
  return name && name !== id ? `${name} (${id})` : id;
}
