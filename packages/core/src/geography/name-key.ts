/**
 * How the matcher compares place text: names folded for accents, case, punctuation and spacing,
 * and codes compared as numbers when they are all digits. Pure. The feature index, the near-match
 * search and the editor's region search all fold names here, so they agree on what counts as the
 * same name.
 */

const COMBINING_MARKS = /\p{M}/gu;
const NOT_LETTER_DIGIT_OR_SPACE = /[^\p{L}\p{N}\s]/gu;
const RUNS_OF_SPACE = /\s+/gu;
const ALL_DIGITS = /^\d+$/;
const LEADING_ZEROS = /^0+(?=\d)/;

/**
 * A name as the matcher compares it: no diacritics or punctuation, lowercase, single spaces,
 * trimmed. "Côte d'Ivoire" and "cote divoire" give the same key.
 */
export function nameKey(text: string): string {
  return text
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(NOT_LETTER_DIGIT_OR_SPACE, '')
    .replace(RUNS_OF_SPACE, ' ')
    .trim();
}

/** A code as compared: lowercase, and an all-digit code as its number, so "06" equals "6". */
export function codeKey(text: string): string {
  const code = text.trim().toLowerCase();
  return ALL_DIGITS.test(code) ? code.replace(LEADING_ZEROS, '') : code;
}
