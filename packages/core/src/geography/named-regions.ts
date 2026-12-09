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

/** The positions in `records` of the regions under each parent term, keyed as compared. */
interface ParentTerms {
  byName: Map<string, number[]>;
  byCode: Map<string, number[]>;
}

/** Files every record under each of its parent's terms, reading each record once. */
function parentTerms(records: readonly NamedRecord[]): ParentTerms {
  const byName = new Map<string, number[]>();
  const byCode = new Map<string, number[]>();
  const file = (terms: Map<string, number[]>, key: string, position: number) => {
    if (key === '') return;
    const filed = terms.get(key);
    if (!filed) terms.set(key, [position]);
    else if (filed.at(-1) !== position) filed.push(position);
  };
  records.forEach(({ parents }, position) => {
    for (const { name, code } of parents) {
      file(byName, name, position);
      file(byCode, code, position);
    }
  });
  return { byName, byCode };
}

/**
 * `FeatureIndex.named` over `records`. The regions under a parent come from a map of parent terms
 * built once, on the first ask, so a report asking for every distinct cell of a column costs one
 * pass over the set, not one per cell; each parent's list is kept once built.
 */
export function namedLookup(records: readonly NamedRecord[]): FeatureIndex['named'] {
  const all = records.map(({ id, name, names }) => ({ id, name, names }));
  const lists = new Map<string, ReturnType<FeatureIndex['named']>>();
  let terms: ParentTerms | undefined;
  return (parent) => {
    if (parent === undefined) return all;
    const { name, code } = parentKeys(parent);
    const key = `${name}\u0000${code}`;
    const built = lists.get(key);
    if (built) return built;
    terms ??= parentTerms(records);
    const positions = new Set([
      ...(terms.byName.get(name) ?? []),
      ...(terms.byCode.get(code) ?? []),
    ]);
    const list = [...positions].sort((a, b) => a - b).flatMap((position) => all[position] ?? []);
    lists.set(key, list);
    return list;
  };
}
