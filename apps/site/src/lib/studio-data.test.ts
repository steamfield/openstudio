// @vitest-environment node
/**
 * What the landing islands' browser tests can't see of the read-only view of
 * core: that a paste reads to the same project each time, and that a table
 * has no series. The column types, suggestions, refusals and highlights are
 * checked where a reader sees them, in the islands' browser tests.
 */
import { describe, expect, it } from 'vitest';
import { highlightedSeries, readPastedTable, seriesNames } from './studio-data';

describe('readPastedTable', () => {
  it('reads the same text to the same project every time', () => {
    const text = 'party,seats\nGreens,41\nLiberals,27\n';
    expect(readPastedTable(text)).toEqual(readPastedTable(text));
  });
});

describe('seriesNames and highlightedSeries', () => {
  it('gives a table no series', () => {
    const reading = readPastedTable('party,seats\nGreens,41\n');
    if (!reading.ok) throw new Error(reading.message);
    expect(seriesNames(reading.project)).toEqual([]);
    expect(highlightedSeries(reading.project)).toEqual([]);
  });
});
