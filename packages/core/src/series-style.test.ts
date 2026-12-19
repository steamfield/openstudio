import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../samples/patterns';
import { refineProject } from '../test/fixtures/refine-projects';
import { categoryField, changeSeriesColor, seriesColors, singleColorOf } from './series-style';
import { chartOf } from './spec-kind';

describe('series color editing', () => {
  it('keeps only resolved colors when an authored domain extends past its range', () => {
    const chart = structuredClone(revenueSpec);
    chart.encoding.color = {
      field: 'company',
      type: 'nominal',
      scale: {
        domain: ['Unplotted', 'Acme', 'Missing', 'Beta'],
        range: ['#123456', '#654321'],
        scheme: 'green',
      },
    };
    const colors = new Map([
      ['Acme', '#654321'],
      ['Beta', '#abcdef'],
    ]);
    expect(changeSeriesColor(chart, colors, 'Acme', '#ff0000')).toEqual({
      ...chart,
      encoding: {
        ...chart.encoding,
        color: {
          ...chart.encoding.color,
          scale: {
            domain: ['Unplotted', 'Acme', 'Beta'],
            range: ['#123456', '#ff0000', '#abcdef'],
            scheme: 'green',
          },
        },
      },
    });
  });

  it('shows compiled colors and preserves unedited colors across data reorder', () => {
    const before = seriesColors(revenueSpec);
    expect(before.size).toBeGreaterThan(2);
    const name = [...before.keys()][0];
    const next = changeSeriesColor(revenueSpec, before, name, '#ff0000');
    const after = seriesColors({ ...next, data: [...next.data].reverse() });
    expect(after.get(name)).toBe('#ff0000');
    for (const [key, color] of before) if (key !== name) expect(after.get(key)).toBe(color);
  });
});

describe('color sources', () => {
  it.each(['bar', 'column', 'pie', 'line'] as const)('reads the %s category field', (type) => {
    const chart = chartOf(refineProject(type).spec);
    if (!chart) throw new Error('Expected a chart');
    expect(categoryField(chart)).toBe(type === 'line' ? 'year' : 'company');
  });

  it('reads a value color before mark paint and lowercases it', () => {
    const chart = structuredClone(revenueSpec);
    chart.encoding.color = { value: '#ABCDEF' };
    expect(singleColorOf(chart)).toBe('#abcdef');
  });

  it('reads compiled fill and stroke when no value color is authored', () => {
    const chart = chartOf(refineProject('bar').spec);
    if (!chart) throw new Error('Expected a chart');
    chart.mark = { type: 'bar', fill: '#ABCDEF' };
    expect(singleColorOf(chart)).toBe('#abcdef');
    const line = structuredClone(revenueSpec);
    line.mark = { type: 'line', stroke: '#ABCDEF' };
    expect(singleColorOf(line)).toBe('#abcdef');
  });

  it.each([
    ['range', '#9d9d9d'],
    ['area', '#2278ae'],
  ] as const)('reads the rendered paint of a %s chart', (type, color) => {
    const chart = chartOf(refineProject(type).spec);
    if (!chart) throw new Error('Expected a chart');
    expect(singleColorOf(chart)).toBe(color);
  });

  it.each(['lollipop', 'dot'] as const)(
    'reads the editable %s dots before decorative marks',
    (type) => {
      const chart = chartOf(refineProject(type).spec);
      if (!chart) throw new Error('Expected a chart');
      expect(singleColorOf(chart)).toBe('#0066a7');
      chart.mark = { type: type === 'dot' ? 'point' : 'lollipop', fill: '#ABCDEF' };
      expect(singleColorOf(chart)).toBe('#abcdef');
    },
  );
});
