/** Ranking cases and the fit constraints implied by each suggestion. */
import { describe, expect, it } from 'vitest';
import { suggestChartTypes } from './suggest';
import type { ColumnProfile, GalleryTypeId } from './types';

const cases: { name: string; profile: ColumnProfile; expected: GalleryTypeId[] }[] = [
  {
    name: 'date and two numbers precede scatter',
    profile: {
      columns: [
        { field: 'day', type: 'date' },
        { field: 'a', type: 'number' },
        { field: 'b', type: 'number' },
      ],
      texts: 0,
      dates: 1,
      numbers: 2,
    },
    expected: ['line', 'area', 'column'],
  },
  {
    name: 'category and two numbers precede scatter',
    profile: {
      columns: [
        { field: 'place', type: 'text' },
        { field: 'a', type: 'number' },
        { field: 'b', type: 'number' },
      ],
      texts: 1,
      dates: 0,
      numbers: 2,
    },
    expected: ['bar', 'column', 'donut'],
  },
  {
    name: 'date and number take precedence over category',
    profile: {
      columns: [
        { field: 'place', type: 'text' },
        { field: 'day', type: 'date' },
        { field: 'value', type: 'number' },
      ],
      texts: 1,
      dates: 1,
      numbers: 1,
    },
    expected: ['line', 'area', 'column'],
  },
  {
    name: 'category and number',
    profile: {
      columns: [
        { field: 'place', type: 'text' },
        { field: 'value', type: 'number' },
      ],
      texts: 1,
      dates: 0,
      numbers: 1,
    },
    expected: ['bar', 'column', 'donut'],
  },
  {
    name: 'two numbers',
    profile: {
      columns: [
        { field: 'x', type: 'number' },
        { field: 'y', type: 'number' },
      ],
      texts: 0,
      dates: 0,
      numbers: 2,
    },
    expected: ['point', 'histogram'],
  },
  {
    name: 'one number',
    profile: { columns: [{ field: 'x', type: 'number' }], texts: 0, dates: 0, numbers: 1 },
    expected: ['histogram'],
  },
  {
    name: 'text only',
    profile: { columns: [{ field: 'place', type: 'text' }], texts: 1, dates: 0, numbers: 0 },
    expected: [],
  },
  {
    name: 'date only',
    profile: { columns: [{ field: 'day', type: 'date' }], texts: 0, dates: 1, numbers: 0 },
    expected: [],
  },
  { name: 'empty data', profile: { columns: [], texts: 0, dates: 0, numbers: 0 }, expected: [] },
];

describe('Suggestions', () => {
  it.each(cases)('ranks the full list for $name', ({ profile, expected }) => {
    expect(suggestChartTypes(profile)).toEqual(expected);
  });

  it.each(cases)('every suggestion fits the independent fit rules for $name', ({ profile }) => {
    const fits: Partial<Record<GalleryTypeId, boolean>> = {
      line: profile.numbers >= 1 && (profile.texts + profile.dates >= 1 || profile.numbers >= 2),
      area: profile.numbers >= 1 && (profile.texts + profile.dates >= 1 || profile.numbers >= 2),
      column: profile.numbers >= 1 && profile.texts + profile.dates >= 1,
      bar: profile.numbers >= 1 && profile.texts + profile.dates >= 1,
      donut: profile.numbers >= 1 && profile.texts >= 1,
      point: profile.numbers >= 2,
      histogram: profile.numbers >= 1,
    };
    expect(suggestChartTypes(profile).map((id) => [id, fits[id]])).toEqual(
      suggestChartTypes(profile).map((id) => [id, true]),
    );
  });
});
