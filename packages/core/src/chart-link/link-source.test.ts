/** Source labels stay separate from the chart and are never decoded. */

import { expect, it } from 'vitest';
import { linkSource } from './link-source';

const longest = `1${'a'.repeat(63)}`;

it.each([
  ['one digit', 'source=1', '1'],
  ['64 characters', `source=${longest}`, longest],
  ['punctuation before json', 'source=ask.v1-web_2&json={}', 'ask.v1-web_2'],
  ['the first of two', 'spec=a+b/c==&source=ask&source=other', 'ask'],
  ['an invalid first label', 'source=&source=other', undefined],
  ['part of the chart', 'json={}&source=ask', undefined],
  ['absent', 'spec=abc', undefined],
  ['empty', 'source=', undefined],
  ['uppercase', 'source=Ask', undefined],
  ['spaced', 'source=ask page', undefined],
  ['percent-encoded', 'source=%61sk', undefined],
  ['leading punctuation', 'source=-ask', undefined],
  ['65 characters', `source=${longest}b`, undefined],
])('reads a source label with %s', (_, parameters, expected) => {
  expect(linkSource(parameters)).toBe(expected);
});
