/** The hero headline split into words for its word-by-word entrance. */
import { describe, expect, it } from 'vitest';
import { landingCopy } from '../../../landing/copy';
import { afterHeadlineMs, headlineWords } from './headline-words';

describe('headlineWords', () => {
  it('splits the headline into indexed words that join back to it', () => {
    const words = headlineWords(landingCopy.headline);
    expect(words).toEqual(
      ['A', 'chart', 'and', 'table', 'editor', 'for', 'newsroom', 'graphics', 'desks'].map(
        (word, index) => ({ word, index }),
      ),
    );
    expect(words.map((entry) => entry.word).join(' ')).toBe(landingCopy.headline);
  });

  it('keeps punctuation with its word, ignores extra spaces and gives nothing for an empty line', () => {
    expect(headlineWords('  Paste,   then   chart. ')).toEqual([
      { word: 'Paste,', index: 0 },
      { word: 'then', index: 1 },
      { word: 'chart.', index: 2 },
    ]);
    expect(headlineWords('')).toEqual([]);
  });

  it('starts the text after the headline once its last word has begun', () => {
    expect(afterHeadlineMs(headlineWords('One two three'), 40)).toBe(180);
  });
});
