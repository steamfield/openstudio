/** The compact chart's label policy preserves the full chart and its series colors. */
import type { ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { compactSpec } from './compact-spec';

const labels = { format: ',.0f', suffix: 'bn', placement: 'outside' } as const;

test.each([
  { name: 'absent highlight', highlight: undefined, expected: false },
  { name: 'empty highlight', highlight: [], expected: false },
  {
    name: 'one highlighted series',
    highlight: 'Apple',
    expected: { ...labels, highlightedOnly: true },
  },
  {
    name: 'several highlighted series',
    highlight: ['Apple', 'Meta'],
    expected: { ...labels, highlightedOnly: true },
  },
])(
  'compact value labels follow $name for every hero chart type and height',
  ({ highlight, expected }) => {
    const encoding = {
      x: { field: 'year', type: 'temporal' },
      y: { field: 'revenue', type: 'quantitative' },
      color: { field: 'company', type: 'nominal', highlight },
    } satisfies Encoding;
    const base = {
      data: [
        { year: '2024-01-01', company: 'Amazon', revenue: 638 },
        { year: '2024-01-01', company: 'Apple', revenue: 396 },
        { year: '2024-01-01', company: 'Meta', revenue: 164 },
      ],
      encoding,
      labels,
    };
    const specs: ChartSpec[] = [
      { ...base, mark: 'line' },
      { ...base, mark: 'bar', encoding: { ...encoding, y: { ...encoding.y, stack: null } } },
      { ...base, mark: 'area', encoding: { ...encoding, y: { ...encoding.y, stack: 'zero' } } },
    ];
    for (const input of specs) {
      const before = structuredClone(input);
      for (const height of [120, 256]) {
        const compact = compactSpec(input, height);
        if ('type' in compact) throw new Error('A chart became a table or map.');
        expect({ labels: compact.labels, color: compact.encoding.color, original: input }).toEqual({
          labels: expected,
          color: before.encoding.color,
          original: before,
        });
      }
    }
  },
);
