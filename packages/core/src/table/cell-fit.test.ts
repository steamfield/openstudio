/** The "Show as" fit: the cases found in review. */
import { type ColumnConfig, isTableSpec, type TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { tableSpec } from '../../test/generate/tables-custom';
import { countriesTable } from '../../test/table-fixtures';
import {
  CELL_VISUALIZATIONS,
  type CellFit,
  type CellVisualization,
  categoryLimit,
  cellVisualization,
  cellVisualizationFit,
} from './cell-fit';
import { columnValues } from './column-values';

const DEFAULT_LIMIT = 6;

const NUMBERS = 'Needs numbers';

/** The rule table from the plan: the reason and hint of each option that does not fit. */
function refusal(id: CellVisualization, limit: number, empty: boolean): CellFit {
  if (id === 'plain') return { fits: true };
  if (empty) return { fits: false, reason: 'This column is empty.', hint: 'No values' };
  const refusals: Record<Exclude<CellVisualization, 'plain'>, { reason: string; hint: string }> = {
    bar: { reason: 'Bar needs a column of numbers.', hint: NUMBERS },
    heatmap: { reason: 'Heatmap needs a column of numbers.', hint: NUMBERS },
    delta: { reason: 'Change needs a column of numbers.', hint: NUMBERS },
    sparkline: {
      reason: 'Sparkline needs a column of number lists.',
      hint: 'Needs number lists',
    },
    image: {
      reason: 'Image needs links that start with https://, http:// or data:image/.',
      hint: 'Needs image links',
    },
    flag: {
      reason: 'Flag needs two-letter country codes, such as FR.',
      hint: 'Needs country codes',
    },
    category: {
      reason: `Colored category needs ${limit} or fewer different values.`,
      hint: `Needs ${limit} or fewer values`,
    },
  };
  return { fits: false, ...refusals[id] };
}

/** The whole record a column should get when exactly the `fitting` options fit. */
function record(
  fitting: CellVisualization[],
  { limit = DEFAULT_LIMIT, empty = false } = {},
): Record<CellVisualization, CellFit> {
  return Object.fromEntries(
    CELL_VISUALIZATIONS.map((id) => [
      id,
      fitting.includes(id) ? { fits: true } : refusal(id, limit, empty),
    ]),
  ) as Record<CellVisualization, CellFit>;
}

/** A one-column table over `values`, with optional spec overrides such as `fields` or `theme`. */
function tableOfValues(values: unknown[], overrides: Partial<TableSpec> = {}): TableSpec {
  // Keep these authored columns and their settings when reading the table.
  return {
    type: 'table',
    data: values.map((value) => ({ v: value as never })),
    columns: [{ key: 'v', label: 'V' }],
    ...overrides,
  };
}

function fitOf(values: unknown[], overrides: Partial<TableSpec> = {}) {
  return cellVisualizationFit(tableOfValues(values, overrides), 0);
}

const words = (count: number) => Array.from({ length: count }, (_, index) => `Word ${index}`);

const eightColors = [
  '#111111',
  '#222222',
  '#333333',
  '#444444',
  '#555555',
  '#666666',
  '#777777',
  '#888888',
];

describe('the fit of the countries table columns', () => {
  const countries: [string, CellVisualization[]][] = [
    ['Country', ['plain']],
    ['Code', ['plain', 'flag']],
    ['Logo', ['plain', 'image']],
    ['Trend', ['plain', 'sparkline']],
    ['Population', ['plain', 'bar', 'heatmap', 'delta']],
    ['Change', ['plain', 'bar', 'heatmap', 'delta']],
    ['Region', ['plain', 'category']],
    ['Joined', ['plain']],
    ['Notes', ['plain']],
  ];

  it.each(countries)(
    '%s fits exactly its options and refuses the rest with reasons',
    (heading, fitting) => {
      const index = countriesTable.columns.findIndex((column) => column.label === heading);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(cellVisualizationFit(countriesTable, index)).toEqual(record(fitting));
    },
  );

  it('refuses Colored category for the eight countries with the limit of six', () => {
    const fit = cellVisualizationFit(countriesTable, 0);
    expect(fit.category).toEqual({
      fits: false,
      reason: 'Colored category needs 6 or fewer different values.',
      hint: 'Needs 6 or fewer values',
    });
  });
});

describe('the fit of the stock sample columns', () => {
  const stockSpec = referencePatterns.find(({ id }) => id === 'table')?.spec;
  const sample = stockSpec && isTableSpec(stockSpec) ? stockSpec : null;
  if (!sample) throw new Error('Expected the table sample.');
  const stocks: [string, CellVisualization[]][] = [
    ['Ticker', ['plain']],
    ['Company', ['plain']],
    ['Price', ['plain', 'bar', 'heatmap', 'delta']],
    ['YTD change (%)', ['plain', 'bar', 'heatmap', 'delta']],
    ['Sector', ['plain', 'category']],
    ['Recent trend', ['plain', 'sparkline']],
  ];

  it.each(stocks)('%s fits exactly its options', (heading, fitting) => {
    const index = sample.columns.findIndex((column) => column.label === heading);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(cellVisualizationFit(sample, index)).toEqual(record(fitting));
  });
});

describe('edge cases of the fit', () => {
  it('an all-blank column fits only Text and says the column is empty for the rest', () => {
    expect(fitOf([null, undefined, null])).toEqual(record(['plain'], { empty: true }));
  });

  it('lowercase "fr" fits Flag', () => {
    expect(fitOf(['fr', 'de'])).toEqual(record(['plain', 'flag', 'category']));
  });

  it('"FRA" is not a country code', () => {
    expect(fitOf(['FRA'])).toEqual(record(['plain', 'category']));
  });

  it('a list with a string in it is not a number list', () => {
    expect(
      fitOf([
        [1, 2, 3],
        [1, 'x', 3],
      ]),
    ).toEqual(record(['plain', 'category']));
  });

  it('a one-number list is not a sparkline', () => {
    expect(fitOf([[5], [6]])).toEqual(record(['plain', 'category']));
  });

  it('"logo.png" and "ftp://x" are not image links', () => {
    expect(fitOf(['logo.png', 'ftp://x'])).toEqual(record(['plain', 'category']));
  });

  it('https, http and data:image links are image links', () => {
    expect(
      fitOf(['https://a.test/a.png', 'http://a.test/b.png', 'data:image/png;base64,AAAA']),
    ).toEqual(record(['plain', 'image', 'category']));
  });

  it('numeric strings from a CSV fit Bar because the type comes from the field type', () => {
    expect(fitOf(['12', '7', '3.5'])).toEqual(
      record(['plain', 'bar', 'heatmap', 'delta', 'category']),
    );
  });

  it('a numeric-looking column typed as text in the spec fields does not fit Bar', () => {
    expect(fitOf([1, 2, 3], { fields: { v: { type: 'text' } } })).toEqual(
      record(['plain', 'category']),
    );
  });

  it('a numeric column with three distinct values fits Colored category too', () => {
    expect(fitOf([1, 2, 3, 1])).toEqual(record(['plain', 'bar', 'heatmap', 'delta', 'category']));
  });

  it('with the default theme six values fit Colored category and seven do not', () => {
    expect(categoryLimit(tableOfValues([]))).toBe(6);
    expect(fitOf(words(6))).toEqual(record(['plain', 'category']));
    expect(fitOf(words(7))).toEqual(record(['plain']));
  });

  it('a theme with eight categorical colors fits eight values and refuses nine', () => {
    const theme = { colors: eightColors };
    expect(categoryLimit(tableOfValues([], { theme }))).toBe(8);
    expect(fitOf(words(8), { theme })).toEqual(record(['plain', 'category'], { limit: 8 }));
    expect(fitOf(words(9), { theme })).toEqual(record(['plain'], { limit: 8 }));
    expect(fitOf(words(9), { theme }).category).toEqual({
      fits: false,
      reason: 'Colored category needs 8 or fewer different values.',
      hint: 'Needs 8 or fewer values',
    });
  });

  it('a column of "" and "Tech" counts two distinct values', () => {
    const spec = tableOfValues(['', 'Tech']);
    expect(columnValues(spec, 'v')).toEqual({
      type: 'text',
      presentCount: 2,
      distinct: 2,
      scalars: true,
      numberLists: false,
      imageLinks: false,
      countryCodes: false,
    });
  });

  it('null and undefined are absent but "" is a value', () => {
    expect(columnValues(tableOfValues(['', 'Tech', null, undefined, 'Tech']), 'v')).toMatchObject({
      presentCount: 3,
      distinct: 2,
    });
  });

  it('a column whose only present values are "" fits Text and Colored category and nothing else', () => {
    expect(columnValues(tableOfValues(['', '']), 'v')).toMatchObject({
      presentCount: 2,
      distinct: 1,
    });
    expect(fitOf(['', ''])).toEqual(record(['plain', 'category']));
  });

  it('a column of one-number lists is typed number yet fits no number or list option', () => {
    const spec = tableOfValues([[5], [6]]);
    expect(columnValues(spec, 'v')).toMatchObject({ type: 'number', scalars: false });
    const fit = cellVisualizationFit(spec, 0);
    expect(fit).toEqual(record(['plain', 'category']));
    expect(fit.bar).toEqual({
      fits: false,
      reason: 'Bar needs a column of numbers.',
      hint: NUMBERS,
    });
  });

  it('throws for a column index outside the table', () => {
    expect(() => cellVisualizationFit(countriesTable, countriesTable.columns.length)).toThrow(
      RangeError,
    );
    expect(() => cellVisualizationFit(countriesTable, -1)).toThrow(RangeError);
  });
});

describe('cellVisualization', () => {
  it('names the feature the engine draws when several are set, dropping them one by one', () => {
    const remaining: ColumnConfig = {
      key: 'v',
      sparkline: {},
      bar: {},
      delta: {},
      heatmap: {},
      image: {},
      flag: true,
      categoryColors: {},
    };
    const features = [
      'sparkline',
      'bar',
      'delta',
      'heatmap',
      'image',
      'flag',
      'categoryColors',
    ] as const;
    const drawn = features.map((feature) => {
      const result = cellVisualization(remaining);
      delete remaining[feature];
      return result;
    });
    expect(drawn).toEqual(['sparkline', 'bar', 'delta', 'heatmap', 'image', 'flag', 'category']);
    expect(cellVisualization({ key: 'v' })).toBe('plain');
  });
});

it('says a table with no columns has none when asked for a column', () => {
  expect(() => cellVisualizationFit(tableSpec([]), 0)).toThrow(
    new RangeError('Column 0 is not in this table, which has no columns.'),
  );
});
