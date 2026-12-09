/**
 * The map sentences built in the editor agree with their counts at 0, 1 and 2 (and the step
 * sentence at one color): the histogram's empty-step note, the Match section's all-matched line,
 * the upload dialog's match count and the symbol picker's rows with no coordinates.
 */
import type { MatchReport } from '@openstudio/core/geography/types';
import { describe, expect, it } from 'vitest';
import { missingCoordinates } from '../../chart-type/PickerIntro';
import { matchCount } from '../../chart-type/upload-copy';
import { matchView } from './match/match-view';
import { histogramSentences } from './scale-wording';

const FIVE_EQUAL = { mode: 'stepped', method: 'equal', classes: 5 } as const;
const BREAKS = [1.5, 2.5, 3.5, 4.5];

describe('the empty-step note', () => {
  it.each([
    [[1, 2, 3, 4, 5], 'Places per step: 1, 1, 1, 1, 1.'],
    [
      [1, 3, 4, 5],
      'Places per step: 1, 0, 1, 1, 1. 1 of the 5 steps holds no places, so the map shows 4 colors.',
    ],
    [
      [1, 4, 5],
      'Places per step: 1, 0, 0, 1, 1. 2 of the 5 steps hold no places, so the map shows 3 colors.',
    ],
    [
      [1, 1],
      'Places per step: 2, 0, 0, 0, 0. 4 of the 5 steps hold no places, so the map shows 1 color.',
    ],
  ])('over %j reads as its count', (values, sentence) => {
    expect(histogramSentences(values, FIVE_EQUAL, BREAKS)).toEqual([sentence]);
  });
});

/** A report whose `matched` places all found a region, with nothing left over. */
const settled = (matched: number): MatchReport => ({
  regions: 51,
  matched: Array.from({ length: matched }, (_, index) => ({
    place: `Place ${index}`,
    featureId: String(index),
    rows: 1,
  })),
  unmatched: [],
  ambiguous: [],
  duplicates: [],
  ignored: [],
});

describe('the all-matched line', () => {
  it.each([
    [0, 'No places to match.'],
    [1, '1 place matched.'],
    [2, 'All 2 places matched.'],
  ])('with a count of %i reads as its count', (matched, line) => {
    expect(matchView(settled(matched), []).allMatched).toBe(line);
  });
});

describe('the upload match count', () => {
  it.each([
    [0, 'None match'],
    [1, '1 of 3 places matches'],
    [2, '2 of 3 places match'],
  ])('with a count of %i reads as its count', (matched, line) => {
    expect(matchCount({ column: 'District', matched, places: 3, unmatched: [] })).toBe(line);
  });

  it('counts one place in the singular', () => {
    expect(matchCount({ column: 'District', matched: 1, places: 1, unmatched: [] })).toBe(
      '1 of 1 place matches',
    );
  });
});

describe('the rows with no coordinates', () => {
  it.each([
    [1, '1 row has no coordinates.'],
    [2, '2 rows have no coordinates.'],
  ])('with a count of %i reads as its count', (rows, line) => {
    expect(missingCoordinates(rows)).toBe(line);
  });
});
