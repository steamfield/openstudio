/**
 * The regions one unmatched place most likely meant: a typo ("Pennsylvnia"), two letters swapped
 * ("Pennsylvaina") or a word cut short with a period ("N. Carolina"). Pure, apart from the filed
 * name lists it keeps per region list. Names are compared as the matcher compares them
 * (`nameKey`), so a near match is never a case or accent the matcher already ignores.
 *
 * The rules, each there to keep a wrong region out:
 * - A place under 8 letters allows one edit, 8 and over two, and never more than a third of its
 *   length, so "Irland" offers Ireland and not Poland.
 * - An alias under 4 letters takes no part, so "All" does not reach Alabama through "ala".
 * - A candidate starts with the place's first letter, or with the first letter of the word after
 *   one cut short ("W. Virginia" may mean Virginia), unless the edit swaps the place's first two
 *   letters; a typo rarely hits the first letter, so "Nambia" offers Namibia and not Zambia.
 * - Closest first, then the longest shared start, then a letter added or two swapped before one
 *   removed or changed, then by name, so "Austrlia" offers Australia before Austria.
 */
import { editDistance } from './edit-distance';
import { nameKey } from './name-key';
import type { FeatureIndex } from './types';

/** Places this many letters long or longer allow two edits; shorter ones allow one. */
const TWO_EDIT_LETTERS = 8;
/** The share of the place's letters a near match may differ by at most. */
const EDITS_PER_LETTER = 1 / 3;
/** Aliases shorter than this ("ala", "ill") are abbreviations, not names a typo comes from. */
const SHORTEST_ALIAS = 4;
/** How many near matches a place offers. */
const MOST_OFFERED = 2;
/**
 * The most names one place is compared with, so a long table of places that match nothing stays
 * quick. Filed by first letter and length, a bundled set rarely offers half this many.
 */
const MOST_COMPARED = 2000;

type Named = ReturnType<FeatureIndex['named']>;

/** One region's compared name, filed under its first letter and length. */
interface NameEntry {
  id: string;
  name: string;
}

/** A region near the place, with what ranks it. */
interface Candidate {
  id: string;
  name: string;
  distance: number;
  /** Letters the place and the name share at their start. */
  sharedStart: number;
  /** 0 for a letter added or two swapped, 1 for one removed, 2 for one changed. */
  editKind: number;
}

/** A region list's names, by first letter and then by length. */
type Filed = Map<string, Map<number, NameEntry[]>>;

const filedLists = new WeakMap<Named, Filed>();

/** `named`'s names filed by first letter and length, once per list; short aliases left out. */
function filed(named: Named): Filed {
  const built = filedLists.get(named);
  if (built) return built;
  const byStart: Filed = new Map();
  for (const { id, name: own, names } of named)
    for (const name of names) {
      if (name !== own && name.length < SHORTEST_ALIAS) continue;
      const byLength = byStart.get(name[0] ?? '') ?? new Map<number, NameEntry[]>();
      byStart.set(name[0] ?? '', byLength);
      const entries = byLength.get(name.length) ?? [];
      entries.push({ id, name });
      byLength.set(name.length, entries);
    }
  filedLists.set(named, byStart);
  return byStart;
}

/** How many edits `key` may be from a near match. */
function editLimit(key: string): number {
  const letters = key.replaceAll(' ', '').length;
  const most = letters < TWO_EDIT_LETTERS ? 1 : 2;
  return Math.min(most, Math.floor(letters * EDITS_PER_LETTER));
}

function sharedStartOf(a: string, b: string): number {
  let shared = 0;
  while (shared < a.length && a[shared] === b[shared]) shared++;
  return shared;
}

/** True when `name` and `key` hold the same letters, so their difference is swaps alone. */
function sameLetters(key: string, name: string): boolean {
  return [...key].sort().join('') === [...name].sort().join('');
}

function editKindOf(key: string, name: string): number {
  if (name.length > key.length) return 0;
  if (name.length < key.length) return 1;
  return sameLetters(key, name) ? 0 : 2;
}

/** True when `name` is `key` with its first two letters swapped and any later edits. */
const swapsFirstTwo = (key: string, name: string) =>
  key.length > 1 && name[0] === key[1] && name[1] === key[0];

/** A place's words as compared, each marked when a period cut it short. */
type CutWords = readonly { word: string; cut: boolean }[];

/**
 * The words of a place with at least one cut short by a period ("N. Carolina"), each as compared
 * and whether it was cut; undefined for a place with no period.
 */
function cutWords(place: string): CutWords | undefined {
  if (!place.includes('.')) return undefined;
  const words = place.split(/\s+/u).filter((word) => word !== '');
  return words.map((word) => ({ word: nameKey(word), cut: word.endsWith('.') }));
}

/** True when `name` has the same words as `words`, a cut word being a start of its word. */
function abbreviates(words: CutWords, name: string): boolean {
  const full = name.split(' ');
  if (words.length !== full.length) return false;
  return words.every(({ word, cut }, i) => {
    const target = full[i] ?? '';
    return cut ? word !== '' && target.startsWith(word) : word === target;
  });
}

/** Keeps the closest showing of each region: a region may be near by its name and an alias. */
function keep(found: Map<string, Candidate>, candidate: Candidate): void {
  const known = found.get(candidate.id);
  if (!known || ranked(candidate, known) < 0) found.set(candidate.id, candidate);
}

/** Negative when `a` ranks before `b`. */
function ranked(a: Candidate, b: Candidate): number {
  return (
    a.distance - b.distance ||
    b.sharedStart - a.sharedStart ||
    a.editKind - b.editKind ||
    (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  );
}

/**
 * The letters a near match of the place may start with: the place's first letter, and after a
 * word cut short with a period the next word's, since "W. Virginia" may mean Virginia.
 */
function allowedStarts(key: string, words: CutWords | undefined): Set<string> {
  const starts = new Set([key[0] ?? '']);
  const uncut = words?.find(({ cut }) => !cut)?.word[0];
  if (uncut !== undefined) starts.add(uncut);
  return starts;
}

/** Each filed entry `limit` edits of `key` could reach, that starts with one of `starts`. */
function* entriesNear(byStart: Filed, key: string, limit: number, starts: ReadonlySet<string>) {
  for (const start of starts) {
    const byLength = byStart.get(start);
    if (!byLength) continue;
    for (let length = key.length - limit; length <= key.length + limit; length++)
      yield* byLength.get(length) ?? [];
  }
}

/** Each filed entry that swaps the first two letters of `key`, within `limit` edits by length. */
function* swappedEntries(byStart: Filed, key: string, limit: number) {
  if (key.length < 2 || key[0] === key[1]) return;
  for (const entry of entriesNear(byStart, key, limit, new Set([key[1] ?? ''])))
    if (swapsFirstTwo(key, entry.name)) yield entry;
}

/** The comparisons one place's search may make, left after each. */
interface Budget {
  left: number;
}

/**
 * The regions within `limit` edits of `key` that the first-letter rule allows, until the budget
 * runs out.
 */
function typos(
  byStart: Filed,
  key: string,
  limit: number,
  starts: ReadonlySet<string>,
  found: Map<string, Candidate>,
  budget: Budget,
): void {
  const near = [entriesNear(byStart, key, limit, starts), swappedEntries(byStart, key, limit)];
  for (const entries of near)
    for (const { id, name } of entries) {
      if (budget.left-- <= 0) return;
      const distance = editDistance(key, name, limit);
      if (distance > limit) continue;
      const editKind = editKindOf(key, name);
      keep(found, { id, name, distance, sharedStart: sharedStartOf(key, name), editKind });
    }
}

/** The regions whose name the place's words cut short with periods, as one edit away. */
function abbreviations(
  byStart: Filed,
  words: CutWords | undefined,
  key: string,
  found: Map<string, Candidate>,
) {
  if (!words) return;
  for (const entries of byStart.get(key[0] ?? '')?.values() ?? [])
    for (const { id, name } of entries)
      if (abbreviates(words, name))
        keep(found, { id, name, distance: 1, sharedStart: sharedStartOf(key, name), editKind: 0 });
}

/**
 * Up to two regions of `named` that `place` most likely meant, best first, by the rules above.
 * Regions one edit away are searched first; two edits away only while fewer than two are found.
 */
export function searchNearMatches(place: string, named: Named): string[] {
  const key = nameKey(place);
  const limit = editLimit(key);
  if (limit === 0) return [];
  const byStart = filed(named);
  const words = cutWords(place);
  const starts = allowedStarts(key, words);
  const found = new Map<string, Candidate>();
  const budget = { left: MOST_COMPARED };
  abbreviations(byStart, words, key, found);
  typos(byStart, key, 1, starts, found, budget);
  if (found.size < MOST_OFFERED && limit > 1) typos(byStart, key, limit, starts, found, budget);
  return [...found.values()]
    .sort(ranked)
    .slice(0, MOST_OFFERED)
    .map(({ id }) => id);
}
