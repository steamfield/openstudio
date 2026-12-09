/**
 * How a {@link Combobox} orders its options for what the author typed. Pure. Text is compared
 * folded, without case or accents, so "cote" finds "Côte d'Ivoire" as the place matcher would.
 * An option whose label starts with the text comes first, then one with a keyword that does (a
 * code, or a county's state), then one with a word that starts with it, then one that holds it
 * anywhere, then one where every typed word starts a word of its label or keywords ("Washington
 * OR"); within a rank the options keep their given order.
 */

/** What ranking reads from an option. */
export interface RankedOption {
  /** The text shown, compared folded. */
  label: string;
  /** Other text the option is found by, such as a region's codes ("53", "WA"). */
  keywords?: readonly string[];
}

const WORD_BREAK = /[^\p{L}\p{N}]+/u;
const COMBINING_MARKS = /\p{M}+/gu;

/**
 * `text` as ranking compares it by default: lowercase, with accents taken off. A caller whose
 * options are place names passes core's `nameKey` instead (`ui/` imports nothing of ours), so
 * the list folds names as the matcher does.
 */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(COMBINING_MARKS, '').toLocaleLowerCase('en');
}

/** The words of `text`, already folded. */
function wordsOf(text: string): string[] {
  return text.split(WORD_BREAK).filter((word) => word !== '');
}

/** The option's rank for `needle` (folded), lowest first, or undefined when it does not match. */
function rankOf(
  { label, keywords = [] }: RankedOption,
  needle: string,
  fold: (text: string) => string,
): number | undefined {
  const text = fold(label);
  const terms = keywords.map(fold);
  if (text.startsWith(needle)) return 0;
  if (terms.some((term) => term.startsWith(needle))) return 1;
  const labelWords = wordsOf(text);
  if (labelWords.some((word) => word.startsWith(needle))) return 2;
  if (text.includes(needle)) return 3;
  const typed = wordsOf(needle);
  if (typed.length < 2) return undefined;
  const known = [...labelWords, ...terms.flatMap(wordsOf)];
  return typed.every((word) => known.some((candidate) => candidate.startsWith(word)))
    ? 4
    : undefined;
}

/**
 * The options that match `query`, best first; every option, in order, for an empty query. Text is
 * compared through `fold`, {@link foldText} unless the caller gives its own.
 */
export function rankOptions<T extends RankedOption>(
  options: readonly T[],
  query: string,
  fold: (text: string) => string = foldText,
): T[] {
  const needle = fold(query.trim());
  if (needle === '') return [...options];
  return options
    .flatMap((option) => {
      const rank = rankOf(option, needle, fold);
      return rank === undefined ? [] : [{ option, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ option }) => option);
}
