/**
 * The regions an unmatched place most likely meant: a typo ("Pennsylvnia"), two letters swapped
 * ("Pennsylvaina") or a word cut short with a period ("N. Carolina"). Pure. Names are compared
 * the way the matcher compares them (`nameKey`), so a near match is never a case or accent the
 * matcher already ignores.
 */
import { editDistance } from './edit-distance';
import { nameKey } from './feature-index';
import type { FeatureIndex } from './types';

/** The most edits a near match may be, and the share of the place's length it may be at most. */
const MOST_EDITS = 2;
const EDITS_PER_LETTER = 1 / 3;
/** How many near matches a place offers. */
const MOST_OFFERED = 2;

type Named = ReturnType<FeatureIndex['named']>;

/** One region's compared name, filed under its length. */
interface NameEntry {
  id: string;
  name: string;
  /** Position in topology order, so ties keep that order. */
  order: number;
}

/** Each list from `FeatureIndex.named`, its names filed by length once. */
const byLength = new WeakMap<Named, Map<number, NameEntry[]>>();

function namesByLength(named: Named): Map<number, NameEntry[]> {
  const built = byLength.get(named);
  if (built) return built;
  const lengths = new Map<number, NameEntry[]>();
  named.forEach(({ id, names }, order) => {
    for (const name of names) {
      const entries = lengths.get(name.length) ?? [];
      entries.push({ id, name, order });
      lengths.set(name.length, entries);
    }
  });
  byLength.set(named, lengths);
  return lengths;
}

/**
 * The words of a place with at least one cut short by a period ("N. Carolina"), each as compared
 * and whether it was cut; undefined for a place with no period.
 */
function cutWords(place: string): { word: string; cut: boolean }[] | undefined {
  if (!place.includes('.')) return undefined;
  const words = place.split(/\s+/u).filter((word) => word !== '');
  return words.map((word) => ({ word: nameKey(word), cut: word.endsWith('.') }));
}

/** True when `name` has the same words as `words`, a cut word being a start of its word. */
function abbreviates(words: readonly { word: string; cut: boolean }[], name: string): boolean {
  const full = name.split(' ');
  if (words.length !== full.length) return false;
  return words.every(({ word, cut }, i) => {
    const target = full[i] ?? '';
    return cut ? word !== '' && target.startsWith(word) : word === target;
  });
}

/** Each region near `key` (or that `words` abbreviate) with its closest distance. */
function candidates(place: string, key: string, named: Named, limit: number) {
  const closest = new Map<string, { id: string; distance: number; order: number }>();
  const keep = (entry: NameEntry, distance: number) => {
    const known = closest.get(entry.id);
    if (!known || distance < known.distance) closest.set(entry.id, { ...entry, distance });
  };
  const lengths = namesByLength(named);
  for (let length = key.length - limit; length <= key.length + limit; length++)
    for (const entry of lengths.get(length) ?? []) {
      const distance = editDistance(key, entry.name, limit);
      if (distance <= limit) keep(entry, distance);
    }
  const words = cutWords(place);
  if (words)
    for (const entries of lengths.values())
      for (const entry of entries) if (abbreviates(words, entry.name)) keep(entry, 1);
  return [...closest.values()];
}

/**
 * Up to two regions whose name or alias is within two edits of `name` and within a third of its
 * length, or that `name` abbreviates with periods, closest first, then in topology order; with
 * `parent`, only regions under it. A region in `taken` (matched by another row) is offered only
 * when it is the one candidate.
 */
export function nearMatches(
  place: { name: string; parent?: string },
  index: FeatureIndex,
  taken: ReadonlySet<string>,
): string[] {
  const key = nameKey(place.name);
  const limit = Math.min(MOST_EDITS, Math.floor(key.length * EDITS_PER_LETTER));
  if (limit === 0 || place.parent === '') return [];
  const found = candidates(place.name, key, index.named(place.parent), limit);
  const open = found.length === 1 ? found : found.filter(({ id }) => !taken.has(id));
  return open
    .sort((a, b) => a.distance - b.distance || a.order - b.order)
    .slice(0, MOST_OFFERED)
    .map(({ id }) => id);
}
