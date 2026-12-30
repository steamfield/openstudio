/** Ranking cases and the fit constraints implied by each suggestion. */
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { tableSpec } from '../../test/generate/tables-custom';
import { profileColumns } from './assign';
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

describe('Question filter', () => {
  const revenue = profileColumns(revenueSpec);
  const category: ColumnProfile = {
    columns: [
      { field: 'region', type: 'text' },
      { field: 'value', type: 'number' },
    ],
    dates: 0,
    texts: 1,
    numbers: 1,
  };

  it.each([
    ['comparison', ['bar', 'column', 'grouped-bar']],
    ['change', ['line', 'area', 'column']],
    ['distribution', ['histogram', 'dot']],
    ['composition', ['donut', 'pie', 'stacked-column']],
    ['relationships', []],
    ['geography', []],
  ] as const)('filters the whole list for %s on revenue', (question, revenueExpected) => {
    expect(suggestChartTypes(revenue, question)).toEqual(revenueExpected);
  });

  it.each([
    ['comparison', ['bar', 'column', 'dot']],
    ['change', ['column']],
    ['distribution', ['histogram', 'dot']],
    ['composition', ['donut', 'pie']],
    ['relationships', []],
    ['geography', []],
  ] as const)('filters the whole list for %s on a category and number', (question, expected) => {
    expect(suggestChartTypes(category, question)).toEqual(expected);
  });

  it('suggests a scatter for relationships when two numbers fit', () => {
    const profile: ColumnProfile = {
      columns: [
        { field: 'x', type: 'number' },
        { field: 'y', type: 'number' },
      ],
      numbers: 2,
      texts: 0,
      dates: 0,
    };
    expect(suggestChartTypes(profile, 'relationships')).toEqual(['point']);
  });

  it('keeps the existing ranking when no question is given', () => {
    expect(suggestChartTypes(revenue)).toEqual(['line', 'area', 'column']);
    expect(suggestChartTypes(category)).toEqual(['bar', 'column', 'donut']);
  });
});

it.each([
  [50, ['bar', 'column', 'donut']],
  [51, ['table']],
  [1200, ['table']],
])('suggests a readable display for %i distinct categories', (count, expected) => {
  const data = Array.from({ length: count }, (_, index) => ({
    place: `District ${index}`,
    value: index,
  }));
  const profile = profileColumns(tableSpec(data));
  expect(suggestChartTypes(profile, undefined, data)).toEqual(expected);
});

it('counts distinct categories rather than rows', () => {
  const data = Array.from({ length: 1200 }, (_, index) => ({
    place: `District ${index % 50}`,
    value: index,
  }));
  const profile = profileColumns(tableSpec(data));
  expect(suggestChartTypes(profile, undefined, data)).toEqual(['bar', 'column', 'donut']);
});

it('keeps date series suggested over many observations', () => {
  const dates = Array.from({ length: 1200 }, (_, index) => ({
    day: new Date(Date.UTC(2020, 0, index + 1)).toISOString().slice(0, 10),
    value: index,
  }));
  const dated = profileColumns(tableSpec(dates));
  expect(suggestChartTypes(dated, undefined, dates)).toEqual(['line', 'area', 'column']);
});

it.each([
  ['comparison', ['table']],
  ['composition', ['table']],
  ['distribution', ['histogram']],
  ['relationships', []],
] as const)(
  'keeps %s suggestions readable over a large categorical table',
  (question, expected) => {
    const data = Array.from({ length: 1200 }, (_, index) => ({
      place: `District ${index}`,
      value: index,
    }));
    const profile = profileColumns(tableSpec(data));
    expect(suggestChartTypes(profile, question, data)).toEqual(expected);
  },
);

it.each(['unknown', 'toString', 'constructor', 42, {}])(
  'an unknown question %j has no suggestions',
  (question) => {
    const profile: ColumnProfile = { columns: [], texts: 0, dates: 0, numbers: 0 };
    expect(Reflect.apply(suggestChartTypes, undefined, [profile, question, []])).toEqual([]);
  },
);

it('counts text categories the same way as the drawn labels when numbers and strings mix', () => {
  const data = Array.from({ length: 50 }, (_, index) => [
    { place: index, value: index },
    { place: String(index), value: index },
  ]).flat();
  const profile = profileColumns(tableSpec(data, { fields: { place: { type: 'text' } } }));
  expect(suggestChartTypes(profile, undefined, data)).toEqual(['bar', 'column', 'donut']);
});

it('a grouped numeric year suggests a line only while the author has no other labels', () => {
  const data = ['Illinois', 'Texas'].flatMap((state) =>
    [2020, 2021, 2022].map((year) => ({ state, year, rent: year - 1000 })),
  );
  const profile = profileColumns(tableSpec(data));
  const ranked = (labels?: string[]) =>
    suggestChartTypes(profile, undefined, data, labels && { labels, values: ['rent'] });
  expect([ranked(), ranked(['year']), ranked(['state'])]).toEqual([
    ['line', 'area', 'column'],
    ['line', 'area', 'column'],
    ['bar', 'column', 'donut'],
  ]);
});

it('an automatic group or several selected Values are needed for a grouped suggestion', () => {
  const profile: ColumnProfile = {
    texts: 1,
    numbers: 2,
    dates: 0,
    columns: [
      { field: 'State', type: 'text' },
      { field: 'Sales', type: 'number' },
      { field: 'Profit', type: 'number' },
    ],
  };
  expect(suggestChartTypes(profile, 'comparison')).toEqual(['bar', 'column', 'dot']);
  expect(
    suggestChartTypes(profile, 'comparison', [], {
      labels: ['State'],
      values: ['Sales', 'Profit'],
    }),
  ).toEqual(['bar', 'column', 'grouped-bar']);
});
