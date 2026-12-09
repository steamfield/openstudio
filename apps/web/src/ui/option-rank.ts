/**
 * How a {@link Combobox} orders its options for what the author typed. Pure. An option whose label
 * or keyword starts with the text comes first, then one with a word that starts with it, then one
 * that holds it anywhere; within a rank the options keep their given order.
 */

/** What ranking reads from an option. */
export interface RankedOption {
  /** The text shown, compared without case. */
  label: string;
  /** Other text the option is found by, such as a region's codes ("53", "WA"). */
  keywords?: readonly string[];
}

const WORD_BREAK = /[^\p{L}\p{N}]+/u;

/** The option's rank for `needle`, lowest first, or undefined when it does not match. */
function rankOf({ label, keywords = [] }: RankedOption, needle: string): number | undefined {
  const text = label.toLocaleLowerCase('en');
  const terms = keywords.map((keyword) => keyword.toLocaleLowerCase('en'));
  if (text.startsWith(needle) || terms.some((term) => term.startsWith(needle))) return 0;
  if (text.split(WORD_BREAK).some((word) => word.startsWith(needle))) return 1;
  return text.includes(needle) ? 2 : undefined;
}

/** The options that match `query`, best first; every option, in order, for an empty query. */
export function rankOptions<T extends RankedOption>(options: readonly T[], query: string): T[] {
  const needle = query.trim().toLocaleLowerCase('en');
  if (needle === '') return [...options];
  return options
    .flatMap((option) => {
      const rank = rankOf(option, needle);
      return rank === undefined ? [] : [{ option, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ option }) => option);
}
