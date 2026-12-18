import type { ChartSpec, DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { chartProject } from '../test/generate/charts';
import { dataTable } from '../test/generate/tables-custom';
import { checkAnnual, lineSpacing } from './annual-continuity';
import type { SupportedSpec } from './spec-kind';

const STATES = ['Maryland', 'Utah'];
const WITHOUT_2020 = [2018, 2019, 2021, 2022, 2023, 2024];

/** The Census replay: six years per state with 2020 absent, pasted and charted as a line. */
function censusLine(extra: { State: string; Year: number; Rate: number }[] = []): SupportedSpec {
  const rows = [
    ...STATES.flatMap((State) =>
      WITHOUT_2020.map((Year, i) => ({ State, Year, Rate: 3 + i / 10 })),
    ),
    ...extra,
  ];
  return chartProject('line', {
    refine: 0,
    table: dataTable(rows, {
      roles: { labels: ['Year'], values: ['Rate'], groupBy: ['State'] },
    }),
  }).spec;
}

/** An authored line, for cell types and shapes a paste would not produce. */
function line(
  data: DataRow[],
  encoding: Partial<ChartSpec['encoding']> = {},
  more = {},
): ChartSpec {
  return {
    mark: 'line',
    data,
    encoding: {
      x: { field: 'Year', type: 'temporal' },
      y: { field: 'Rate', type: 'quantitative' },
      ...encoding,
    },
    ...more,
  } as ChartSpec;
}

function yearsOf(series: string | undefined, years: (number | string)[], rate = 1): DataRow[] {
  return years.map((Year) => (series ? { State: series, Year, Rate: rate } : { Year, Rate: rate }));
}

const byState = { color: { field: 'State', type: 'nominal' } } as const;

describe('lineSpacing', () => {
  it.each([
    ['temporal', 'Horizontal spacing follows elapsed time.'],
    ['ordinal', 'Horizontal categories are equally spaced.'],
    ['nominal', 'Horizontal categories are equally spaced.'],
    ['quantitative', 'Horizontal spacing follows numeric values.'],
  ] as const)('names how a line with a %s horizontal field is spaced', (type, sentence) => {
    expect(
      lineSpacing(line(yearsOf(undefined, [2019, 2021]), { x: { field: 'Year', type } })),
    ).toBe(sentence);
  });

  it('reads a pasted annual line as elapsed time', () => {
    expect(lineSpacing(censusLine())).toBe('Horizontal spacing follows elapsed time.');
  });

  it('reads a line whose mark is an object', () => {
    const spec = { ...line(yearsOf(undefined, [2019])), mark: { type: 'line', point: true } };
    expect(lineSpacing(spec as ChartSpec)).toBe('Horizontal spacing follows elapsed time.');
  });

  it.each([
    ['an area', { ...line([]), mark: 'area' }],
    ['a bar chart', { ...line([]), mark: 'bar' }],
    ['a table', { type: 'table', data: [], columns: [] }],
    [
      'a line without a horizontal field',
      { mark: 'line', data: [], encoding: { y: { field: 'Rate', type: 'quantitative' } } },
    ],
    ['a line with no encoding', { mark: 'line', data: [] }],
  ])('says nothing for %s', (_name, spec) => {
    expect(lineSpacing(spec as unknown as SupportedSpec)).toBeUndefined();
  });
});

describe('checkAnnual', () => {
  it('lists the missing year for each state in a pasted annual line', () => {
    expect(checkAnnual(censusLine())).toEqual({
      message: '2 of 2 series are missing years.',
      gaps: ['Maryland is missing 2020.', 'Utah is missing 2020.'],
      note: 'Maryland is missing 2020. Utah is missing 2020.',
    });
  });

  it('stops flagging a state once its 2020 row is restored', () => {
    expect(checkAnnual(censusLine([{ State: 'Utah', Year: 2020, Rate: 3.15 }]))).toEqual({
      message: '1 of 2 series is missing years.',
      gaps: ['Maryland is missing 2020.'],
      note: 'Maryland is missing 2020.',
    });
  });

  it('measures each series between its own first and last values', () => {
    // Together the states span 2015 to 2024; each alone is complete.
    const spec = line(
      [...yearsOf('Maryland', [2015, 2016, 2017]), ...yearsOf('Utah', [2022, 2023, 2024])],
      byState,
    );
    expect(checkAnnual(spec)).toEqual({
      message: 'No years are missing in any of the 2 series.',
      gaps: [],
    });
  });

  it('sorts unsorted dates and joins neighbouring missing years into ranges', () => {
    const spec = line(yearsOf(undefined, ['2016-07-01', '2010-07-01', '2015-07-01', '2012-07-01']));
    expect(checkAnnual(spec)).toEqual({
      message: 'The line is missing years between its first and last values.',
      gaps: ['The line is missing 2011 and 2013–2014.'],
      note: 'The line is missing 2011 and 2013–2014.',
    });
  });

  it('accepts whole year numbers on a numeric axis', () => {
    const spec = line(yearsOf(undefined, [2001, 2003]), {
      x: { field: 'Year', type: 'quantitative' },
    });
    expect(checkAnnual(spec)).toEqual({
      message: 'The line is missing years between its first and last values.',
      gaps: ['The line is missing 2002.'],
      note: 'The line is missing 2002.',
    });
  });

  it('counts a zero as a value and a blank value as a missing year', () => {
    const spec = line(
      [
        ...yearsOf('Maryland', [2019, 2021]),
        { State: 'Maryland', Year: 2020, Rate: 0 },
        ...yearsOf('Utah', [2019, 2021]),
        { State: 'Utah', Year: 2020, Rate: null },
        { State: 'Utah', Year: 2018, Rate: null },
      ],
      byState,
    );
    expect(checkAnnual(spec)).toEqual({
      message: '1 of 2 series is missing years.',
      gaps: ['Utah is missing 2020.'],
      note: 'Utah is missing 2020.',
    });
  });

  it('skips rows without a year and names rows without a series', () => {
    const spec = line(
      [
        ...yearsOf('Maryland', [2019, 2020]),
        { State: 'Maryland', Year: null, Rate: 4 },
        { State: null, Year: 2019, Rate: 1 },
        { State: null, Year: 2021, Rate: 1 },
      ],
      byState,
    );
    expect(checkAnnual(spec)).toEqual({
      message: '1 of 2 series is missing years.',
      gaps: ['Unnamed series is missing 2020.'],
      note: 'Unnamed series is missing 2020.',
    });
  });

  it('reports a complete single line', () => {
    expect(checkAnnual(line(yearsOf(undefined, ['2019', '2020', '2021'])))).toEqual({
      message: 'No years are missing between the first and last values.',
      gaps: [],
    });
  });

  it('checks the plotted rows after the chart filters', () => {
    const spec = line(
      yearsOf(undefined, [2019, 2020, 2021]),
      {},
      {
        transform: [{ filter: { field: 'Year', oneOf: [2019, 2021] } }],
      },
    );
    const before = structuredClone(spec);
    expect(checkAnnual(spec)).toEqual({
      message: 'The line is missing years between its first and last values.',
      gaps: ['The line is missing 2020.'],
      note: 'The line is missing 2020.',
    });
    expect(spec).toEqual(before);
  });

  describe('refuses data it cannot read as one value a year', () => {
    it.each([
      [
        'dates on different days of the year',
        ['2019-01-01', '2020-06-15', '2021-01-01'],
        'Dates fall on different days of the year, so the series are not annual and were not checked.',
      ],
      [
        'two values in one year',
        [2019, 2019, 2021],
        'A series has more than one value in the same year, so the data was not checked.',
      ],
      [
        'impossible calendar dates',
        ['2019-02-30', '2021-02-30'],
        'The horizontal values are not all years, so the annual check does not apply.',
      ],
      [
        'fractional numbers',
        [2019, 2019.5, 2021],
        'The horizontal values are not all years, so the annual check does not apply.',
      ],
      [
        'numbers past any year',
        [2019, 1e12],
        'The horizontal values are not all years, so the annual check does not apply.',
      ],
      [
        'category names',
        ['North', 'South'],
        'The horizontal values are not all years, so the annual check does not apply.',
      ],
      [
        'a single year',
        [2019],
        'Each series needs values in at least two years to check for gaps.',
      ],
    ])('%s', (_name, years, message) => {
      expect(checkAnnual(line(yearsOf(undefined, years)))).toEqual({ message, gaps: [] });
    });

    it('a series with no values', () => {
      const spec = line([
        { Year: 2019, Rate: null },
        { Year: 2021, Rate: null },
      ]);
      expect(checkAnnual(spec)).toEqual({
        message: 'Each series needs values in at least two years to check for gaps.',
        gaps: [],
      });
    });
  });

  describe('refuses shapes it does not apply to without throwing', () => {
    it.each([
      [
        'a bar chart',
        { ...line(yearsOf(undefined, [2019, 2021])), mark: 'bar' },
        'The annual check applies to line charts.',
      ],
      [
        'a table',
        { type: 'table', data: [], columns: [] },
        'The annual check applies to line charts.',
      ],
      [
        'a line without a value field',
        { mark: 'line', data: [], encoding: { x: { field: 'Year', type: 'temporal' } } },
        'The annual check needs a horizontal field and a value field.',
      ],
      [
        'data that is not a list',
        { ...line([]), data: 'rows' },
        'The annual check could not read the plotted rows.',
      ],
      [
        'a transform that is not a list',
        { ...line(yearsOf(undefined, [2019, 2021])), transform: { filter: {} } },
        'The annual check could not read the plotted rows.',
      ],
      [
        'a transform OpenChart rejects',
        { ...line(yearsOf(undefined, [2019, 2021])), transform: [{ window: 5 }] },
        'The annual check could not read the plotted rows.',
      ],
    ])('%s', (_name, spec, message) => {
      expect(checkAnnual(spec as unknown as SupportedSpec)).toEqual({ message, gaps: [] });
    });
  });

  describe('withholds hidden and identity columns', () => {
    const refused = {
      message: 'The annual check is withheld because the chart uses a hidden or identity column.',
      gaps: [],
    };
    const states = [...yearsOf('Maryland', [2019, 2021]), ...yearsOf('Utah', [2019, 2021])];

    it('when the series field is hidden', () => {
      expect(checkAnnual(line(states, byState), new Set(['State']))).toEqual(refused);
    });

    it('when a series field is an identity column', () => {
      const spec = line(
        states,
        { detail: { field: 'State', type: 'nominal' } },
        {
          fields: { State: { type: 'text', role: 'identity' } },
        },
      );
      expect(checkAnnual(spec)).toEqual(refused);
    });

    it('when a filter reads a hidden column', () => {
      const spec = line(
        states.map((row) => ({ ...row, Secret: 1 })),
        byState,
        {
          transform: [{ filter: { field: 'Secret', equal: 1 } }],
        },
      );
      expect(checkAnnual(spec, new Set(['Secret']))).toEqual(refused);
    });

    it('when a calculation reads a hidden column', () => {
      const spec = line(
        states.map((row) => ({ ...row, Secret: 1 })),
        byState,
        {
          transform: [{ calculate: 'datum.Secret * 2', as: 'Doubled' }],
        },
      );
      expect(checkAnnual(spec, new Set(['Secret']))).toEqual(refused);
    });

    it('but checks a chart that reads none of them', () => {
      expect(checkAnnual(line(states, byState), new Set(['Secret']))).toEqual({
        message: '2 of 2 series are missing years.',
        gaps: ['Maryland is missing 2020.', 'Utah is missing 2020.'],
        note: 'Maryland is missing 2020. Utah is missing 2020.',
      });
    });
  });

  describe('keeps long results bounded and offers no note for a cut list', () => {
    it('counts series past the twelfth', () => {
      const names = Array.from({ length: 14 }, (_, i) => `State ${String(i + 1).padStart(2, '0')}`);
      const spec = line(
        names.flatMap((name) => yearsOf(name, [2019, 2021])),
        byState,
      );
      expect(checkAnnual(spec)).toEqual({
        message: '14 of 14 series are missing years.',
        gaps: [
          ...names.slice(0, 12).map((name) => `${name} is missing 2020.`),
          '2 more series have missing years.',
        ],
      });
    });

    it('counts gaps past the sixth in one series', () => {
      const years = Array.from({ length: 9 }, (_, i) => 2000 + i * 2);
      expect(checkAnnual(line(yearsOf(undefined, years)))).toEqual({
        message: 'The line is missing years between its first and last values.',
        gaps: ['The line is missing 2001, 2003, 2005, 2007, 2009, 2011 and 2 more gaps.'],
      });
    });

    it('lists a range across centuries as one gap', () => {
      expect(checkAnnual(line(yearsOf(undefined, [1, 9999])))).toEqual({
        message: 'The line is missing years between its first and last values.',
        gaps: ['The line is missing 2–9998.'],
        note: 'The line is missing 2–9998.',
      });
    });

    it('shortens a long series name', () => {
      const name = 'A'.repeat(80);
      expect(checkAnnual(line(yearsOf(name, [2019, 2021]), byState))).toEqual({
        message: '1 of 1 series is missing years.',
        gaps: [`${'A'.repeat(59)}… is missing 2020.`],
      });
    });
  });
});

describe('spacing and grouping on imported lines', () => {
  it.each([
    ['temporal', 'point', 'Horizontal categories are equally spaced.'],
    ['ordinal', 'time', 'Horizontal spacing follows elapsed time.'],
    ['ordinal', 'linear', 'Horizontal spacing follows numeric values.'],
  ] as const)('uses the %s field’s explicit %s scale', (type, scale, expected) => {
    expect(
      lineSpacing(
        line(yearsOf(undefined, ['2019', '2021', '2022']), {
          x: { field: 'Year', type, scale: { type: scale } },
        }),
      ),
    ).toBe(expected);
  });
  const alternating = [2019, 2020, 2021].map((Year, i) => ({
    Year,
    Rate: i + 1,
    Group: i % 2,
    State: 'Utah',
  }));
  const dash = { field: 'Group', type: 'nominal' } as const;
  it.each([
    ['continuous color', { color: { field: 'Group', type: 'quantitative' } }],
    ['detail', { detail: dash }],
    ['dash when categorical color owns the series', { ...byState, strokeDash: dash }],
  ] as const)('keeps a single rendered series for %s', (_, encoding) => {
    expect(checkAnnual(line(alternating, encoding))).toEqual({
      message: 'No years are missing between the first and last values.',
      gaps: [],
    });
  });
  it('groups by dash alone when color is quantitative', () => {
    expect(
      checkAnnual(
        line(alternating, { color: { field: 'Rate', type: 'quantitative' }, strokeDash: dash }),
      ).gaps,
    ).toEqual(['0 is missing 2020.']);
  });
  it('skips whitespace in the value field', () => {
    const spec = line([
      { Year: 2019, Rate: 1 },
      { Year: 2020, Rate: ' ' },
      { Year: 2021, Rate: 2 },
    ]);
    expect(checkAnnual(spec).gaps).toEqual(['The line is missing 2020.']);
  });
});

it('declines a logarithmic axis with unplottable values', () => {
  const spec = line(
    [
      { Year: 2019, Rate: 1 },
      { Year: 2020, Rate: -1 },
      { Year: 2021, Rate: 3 },
    ],
    { y: { field: 'Rate', type: 'quantitative', scale: { type: 'log' } } },
  );
  expect(checkAnnual(spec)).toEqual({
    message: 'The annual check needs a numeric value axis without a logarithmic scale.',
    gaps: [],
  });
});

describe('annual observations at the disclosure boundary', () => {
  it.each([
    ['precision', '2019-01-01T00:00:00Z', '2021-01-01T00:00:00.000Z'],
    ['UTC year', '2018-12-31T23:00:00-01:00', '2021-01-01T00:00:00Z'],
  ])('compares timestamps at the same instant of year by %s', (_, first, last) => {
    expect(checkAnnual(line(yearsOf(undefined, [first, last])))).toEqual({
      message: 'The line is missing years between its first and last values.',
      gaps: ['The line is missing 2020.'],
      note: 'The line is missing 2020.',
    });
  });

  it('distinguishes a row key from a public series', () => {
    expect(
      checkAnnual(
        line(yearsOf('Private', [2019, 2021]), {
          ...byState,
          key: { field: 'State', type: 'nominal' },
        }),
      ),
    ).toEqual({
      message: 'The annual check is withheld because the chart uses a hidden or identity column.',
      gaps: [],
    });
  });

  it('checks public filters despite identity substrings in values and transform keys', () => {
    const spec = line(yearsOf('Florida', [2019, 2021]), byState, {
      transform: [{ filter: { field: 'State', equal: 'Florida' } }],
    });
    expect(checkAnnual(spec, new Set(['id', 'fi']))).toEqual({
      message: '1 of 1 series is missing years.',
      gaps: ['Florida is missing 2020.'],
      note: 'Florida is missing 2020.',
    });
  });

  it('counts series without enough observations separately', () => {
    const spec = line([...yearsOf('Ohio', [2019, 2020]), ...yearsOf('Texas', [2019])], byState);
    expect(checkAnnual(spec)).toEqual({
      message:
        'No years are missing between the first and last values. 1 series had fewer than two observations.',
      gaps: [],
    });
  });
});
