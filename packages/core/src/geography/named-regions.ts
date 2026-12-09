/**
 * The regions of a feature index by their compared names, optionally only those under one parent
 * (a county's state), and the parent-term comparison both the index's lookup and that list use.
 * Pure, apart from the per-parent lists it keeps once built.
 */
import { codeKey, nameKey } from './name-key';
import type { FeatureIndex } from './types';

/** A parent term as both comparisons read it, worked out once per feature. */
export interface ParentKeys {
  name: string;
  code: string;
}

/** `term` keyed for comparing as a name and as a code. */
export function parentKeys(term: string): ParentKeys {
  return { name: nameKey(term), code: codeKey(term) };
}

/** True when one of `terms` equals `wanted` by name or by code. */
export function keyedParentMatches(
  terms: readonly ParentKeys[],
  { name, code }: ParentKeys,
): boolean {
  return terms.some(
    (term) => (name !== '' && term.name === name) || (code !== '' && term.code === code),
  );
}

/** One feature's compared names (its own name first, when it has one) and its parent's terms. */
export interface NamedRecord {
  id: string;
  /** The feature's own name as compared, or `''` when it has none. */
  name: string;
  /** The name and every alias as compared, without repeats. */
  names: string[];
  parents: ParentKeys[];
}

/**
 * `FeatureIndex.named` over `records`, keeping each parent's list once built: a report asks for
 * the same state for every county row in it, and the near-match search files each list once.
 */
export function namedLookup(records: readonly NamedRecord[]): FeatureIndex['named'] {
  const lists = new Map<string, ReturnType<FeatureIndex['named']>>();
  return (parent) => {
    const wanted = parent === undefined ? undefined : parentKeys(parent);
    const key = wanted === undefined ? '' : `${wanted.name}\u0000${wanted.code}`;
    const built = lists.get(key);
    if (built) return built;
    const list = records
      .filter(({ parents }) => wanted === undefined || keyedParentMatches(parents, wanted))
      .map(({ id, name, names }) => ({ id, name, names }));
    lists.set(key, list);
    return list;
  };
}
