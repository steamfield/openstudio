/**
 * The headline as words, so the hero can set each in its own span and lift
 * them in one after another (ported from the OpenChart site's hero).
 */

/** One word of the headline, with its punctuation, and its place in the line. */
export type HeadlineWord = { word: string; index: number };

/** How far apart the words start, in milliseconds. */
export const WORD_STEP_MS = 45;

/** Splits the headline into indexed words, keeping punctuation and dropping extra spaces. */
export function headlineWords(text: string): HeadlineWord[] {
  return text
    .split(' ')
    .filter(Boolean)
    .map((word, index) => ({ word, index }));
}

/** When the text after the headline starts: just after its last word has begun. */
export function afterHeadlineMs(words: readonly HeadlineWord[], step = WORD_STEP_MS): number {
  return words.length * step + 60;
}
