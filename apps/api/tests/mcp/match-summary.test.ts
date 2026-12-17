/**
 * The wording of the match line an agent reads, over reports shaped as core's matcher returns
 * them for US states and US counties. Which places match is core's; the end-to-end line through
 * `check_chart` on real boundaries is in `map-boundary-loading.test.ts` and the other `map-*.test.ts` files.
 */
import { expect, test } from 'bun:test';
import type { MatchReport } from '@openstudio/core/geography/types';
import { matchLine } from '../../src/mcp/match-summary';

const US_STATES_REGIONS = 56;
const US_COUNTIES_REGIONS = 3231;
const FIX = 'Fix them with map.assignRegion, or leave them off with map.ignorePlace.';

/** A US states report with Ohio matched and whatever `parts` adds. */
function report(parts: Partial<MatchReport>): MatchReport {
  return {
    regions: US_STATES_REGIONS,
    matched: [{ place: 'Ohio', featureId: '39', rows: 1 }],
    unmatched: [],
    ambiguous: [],
    duplicates: [],
    ignored: [],
    ...parts,
  };
}

test('the line names the first 20 unmatched places, then counts the rest', () => {
  const places = Array.from({ length: 23 }, (_, n) => `Nowhere ${n + 1}`);
  const named = places
    .slice(0, 20)
    .map((place) => `“${place}”`)
    .join(', ');
  expect(matchLine(report({ unmatched: places.map((place) => ({ place, rows: 1 })) }))).toBe(
    `Matched 1 of 24 places; 23 not matched (${named} and 3 more); 0 matching more than one region. ${FIX}`,
  );
});

test('rows with no place are counted apart, never named, and ask for no fix', () => {
  const blank = report({
    matched: [
      { place: 'Texas', featureId: '48', rows: 1 },
      { place: 'Ohio', featureId: '39', rows: 1 },
    ],
    unmatched: [{ place: '', rows: 1 }],
  });
  expect(matchLine(blank)).toBe(
    'Matched 2 of 2 places; 0 not matched; 0 matching more than one region; 1 row with no place.',
  );
});

test('a region keyed by more than one row is counted and points to a summary step', () => {
  const duplicated = report({
    matched: [
      { place: 'Texas', featureId: '48', rows: 2 },
      { place: 'Ohio', featureId: '39', rows: 1 },
    ],
    duplicates: [{ featureId: '48', name: 'Texas', rows: 2 }],
  });
  expect(matchLine(duplicated)).toBe(
    'Matched 2 of 2 places; 0 not matched; 0 matching more than one region.\n1 region with more than one row (Texas: 2 rows). Give each region one value with a summary step (data.setSummary).',
  );
});

test.each([
  [
    'more than three candidates names the first three and counts the rest',
    [
      '19069',
      '37069',
      '20059',
      ...Array.from({ length: 21 }, (_, n) => `${n + 1}`.padStart(5, '9')),
    ],
    '19069, 37069, 20059 and 21 more',
  ],
  ['three candidates lists them all', ['17167', '29077', '39023'], '17167, 29077 or 39023'],
])('a place matching more than one region with %s', (_, candidates, ids) => {
  const ambiguous = report({
    regions: US_COUNTIES_REGIONS,
    matched: [
      { place: 'Los Angeles County', featureId: '06037', rows: 1 },
      { place: 'Maricopa County', featureId: '04013', rows: 1 },
    ],
    ambiguous: [{ place: 'Franklin County', candidates }],
  });
  expect(matchLine(ambiguous)).toBe(
    `Matched 2 of 3 places; 0 not matched; 1 matching more than one region (“Franklin County” (${ids})). ${FIX}`,
  );
});
