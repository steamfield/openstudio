// @vitest-environment node
/** The landing demos' read-only view of core: the paste reader, its suggestions, and a chart's series. */
import { describe, expect, it } from 'vitest';
import { highlightedSeries, readPastedTable, seriesNames } from './studio-data';
import { demoContext, runOperation, sampleProject } from './studio-demo';

describe('readPastedTable', () => {
  it('reads the same text to the same project every time, with core’s column types and suggestions', () => {
    const text = 'party,seats\nGreens,41\nLiberals,27\n';
    const first = readPastedTable(text);
    const second = readPastedTable(text);
    expect(first).toEqual(second);
    if (!first.ok) throw new Error(first.message);
    expect(first.columns).toEqual([
      { field: 'party', type: 'text' },
      { field: 'seats', type: 'number' },
    ]);
    expect(first.suggestions).toEqual([
      { type: 'bar', name: 'Bar' },
      { type: 'column', name: 'Column' },
      { type: 'donut', name: 'Donut' },
    ]);
  });

  it('passes the import’s refusal through in its own words', () => {
    expect(readPastedTable('party,seats\nGreens,41,extra')).toEqual({
      ok: false,
      message: 'Row 2 has 3 values and the header has 2 columns.',
    });
  });

  it('suggests nothing for columns no chart can draw', () => {
    const reading = readPastedTable('party,leader\nGreens,Ana\n');
    if (!reading.ok) throw new Error(reading.message);
    expect(reading.suggestions).toEqual([]);
  });
});

describe('seriesNames and highlightedSeries', () => {
  it('lists the chart’s series in data order and the ones it highlights', () => {
    const project = sampleProject('line');
    expect(seriesNames(project)).toEqual(['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta']);
    expect(highlightedSeries(project)).toEqual([]);
    const result = runOperation(
      project,
      { name: 'colors.setHighlight', input: { values: ['Amazon', 'Meta'] } },
      demoContext('test'),
    );
    if (!result.ok) throw new Error(result.message);
    expect(highlightedSeries(result.project)).toEqual(['Amazon', 'Meta']);
  });

  it('gives a table no series', () => {
    const reading = readPastedTable('party,seats\nGreens,41\n');
    if (!reading.ok) throw new Error(reading.message);
    expect(seriesNames(reading.project)).toEqual([]);
    expect(highlightedSeries(reading.project)).toEqual([]);
  });
});
