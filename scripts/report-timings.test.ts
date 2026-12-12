/** The timing report's parsing and table: run with `bun test scripts/report-timings.test.ts`. */
import { describe, expect, test } from 'bun:test';
import { formatTimings, parseTimings, requireTimings } from './report-timings';

describe('parseTimings', () => {
  test('reads each timing line from output mixed with test runner noise', () => {
    const output = [
      'stdout | apps/web/src/store/capacity.test.ts > lists only metadata',
      'TIMING store-list-200-charts {"medianListMs":41.25}',
      ' ✓ lists only metadata for 200 one-megabyte charts 812ms',
      '  TIMING data-grid-flick {"medianFps":59.9,"longestFrameMs":34}  ',
      'not a TIMING line',
    ].join('\n');
    expect(parseTimings(output)).toEqual([
      { id: 'store-list-200-charts', metrics: { medianListMs: 41.25 } },
      { id: 'data-grid-flick', metrics: { medianFps: 59.9, longestFrameMs: 34 } },
    ]);
  });

  test('finds nothing in output without timing lines', () => {
    expect(parseTimings('3 passed\n')).toEqual([]);
  });

  test('refuses a timing line whose numbers are not JSON', () => {
    expect(() => parseTimings('TIMING data-grid-flick {medianFps: 59}')).toThrow(SyntaxError);
  });
});

describe('formatTimings', () => {
  test('prints one aligned row per metric to one decimal place', () => {
    const table = formatTimings([
      { id: 'store-list-200-charts', metrics: { medianListMs: 41.25 } },
      { id: 'data-grid-flick', metrics: { medianFps: 59.94, longestFrameMs: 34 } },
    ]);
    expect(table).toBe(
      [
        'store-list-200-charts  medianListMs    41.3',
        'data-grid-flick        medianFps       59.9',
        'data-grid-flick        longestFrameMs  34.0',
      ].join('\n'),
    );
  });
});

describe('requireTimings', () => {
  const store = { id: 'store-list-200-charts', metrics: { medianListMs: 0.4 } };

  test('passes every report through when each expected id is present', () => {
    expect(requireTimings([store], ['store-list-200-charts'])).toEqual([store]);
  });

  test('names each expected id that printed no timing line', () => {
    expect(() =>
      requireTimings([store], ['store-list-200-charts', 'data-grid-flick', 'other']),
    ).toThrow('No TIMING line for data-grid-flick, other');
  });
});
