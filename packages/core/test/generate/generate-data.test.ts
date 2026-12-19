import { describe, expect, it } from 'vitest';
import { importDelimited } from '../../src/document';
import { featureIndex } from '../../src/geography/feature-index';
import { matchRegions } from '../../src/geography/match';
import {
  ALL_EUROPE_COUNTRIES,
  ALL_US_COUNTIES,
  ALL_US_STATES,
  ALL_WORLD_COUNTRIES,
} from './map-sets';
import { MEASURE_NAMES, MEASURES } from './measures';
import { COUNTY_PLACES, STATE_PLACES } from './places-us';
import { COUNTRY_PLACES } from './places-world';
import type { GeneratedTable } from './table-core';
import { budgetTable, distributionTable, pollTable } from './tables-parts';
import { citiesTable, placesTable } from './tables-places';
import {
  breakdownTable,
  rangeTable,
  rankingTable,
  scatterTable,
  timeSeriesTable,
} from './tables-series';
import { themeFixture } from './themes';

const BUILDERS: Record<string, (seed: number, missing?: number) => GeneratedTable> = {
  timeSeries: (seed, missing) => timeSeriesTable({ seed, missing }),
  ranking: (seed, missing) => rankingTable({ seed, missing }),
  breakdown: (seed, missing) => breakdownTable({ seed, missing }),
  range: (seed, missing) => rangeTable({ seed, missing }),
  scatter: (seed, missing) => scatterTable({ seed, missing }),
  poll: (seed, missing) => pollTable({ seed, missing }),
  budget: (seed, missing) => budgetTable({ seed, missing }),
  distribution: (seed) => distributionTable({ seed }),
  places: (seed, missing) => placesTable({ seed, missing }),
  cities: (seed, missing) => citiesTable({ seed, missing }),
};

describe('seeds', () => {
  it.each(Object.entries(BUILDERS))('%s gives the same table for the same seed', (_name, build) => {
    expect(build(11)).toEqual(build(11));
  });

  it.each(Object.entries(BUILDERS))(
    '%s gives different data for a different seed',
    (_name, build) => {
      expect(build(11).rows).not.toEqual(build(12).rows);
    },
  );

  it("keeps one builder's data when another builder is called in between", () => {
    const before = timeSeriesTable({ seed: 5 });
    rankingTable({ seed: 5 });
    pollTable({ seed: 5 });
    expect(timeSeriesTable({ seed: 5 })).toEqual(before);
  });
});

describe('the CSV a person would paste', () => {
  it.each(Object.entries(BUILDERS))(
    '%s: the import reads every column as the kind it should',
    (_name, build) => {
      const table = build(3, 2);
      const { fields, rows, key } = importDelimited(table.csv);
      expect(Object.keys(fields)).toEqual(table.columns);
      expect(rows.map(({ [key]: _id, ...row }) => row)).toEqual(table.rows);
      for (const column of table.columns) {
        const cells = table.rows.map((row) => row[column]).filter((cell) => cell !== null);
        expect(fields[column]).toBe(
          cells.every((cell) => typeof cell === 'number')
            ? 'number'
            : column === 'Year'
              ? 'date'
              : 'text',
        );
      }
    },
  );

  it('cannot blank a cell of a one-column table, since its CSV line would be empty', () => {
    expect(() => distributionTable({ missing: 1 })).toThrow(
      'A one-column CSV cannot hold a blank cell',
    );
  });

  it('writes currency, percent and counts the way a spreadsheet shows them', () => {
    const income = timeSeriesTable({ seed: 2, measure: 'income', entityCount: 1, yearCount: 2 });
    const turnout = timeSeriesTable({ seed: 2, measure: 'turnout', entityCount: 1, yearCount: 2 });
    const people = timeSeriesTable({
      seed: 2,
      measure: 'population',
      entityCount: 1,
      yearCount: 2,
    });
    const cells = (table: GeneratedTable) =>
      table.csv
        .split('\n')
        .slice(1)
        .map((line) => line.split(',').slice(2).join(','));
    expect(cells(income).every((cell) => /^"\$\d{2},\d{3}"$/.test(cell))).toBe(true);
    expect(cells(turnout).every((cell) => /^\d{2}(\.\d)?%$/.test(cell))).toBe(true);
    expect(cells(people).every((cell) => /^"\d{1,3}(,\d{3})+"$/.test(cell))).toBe(true);
  });
});

describe('missing cells', () => {
  it('blanks exactly the number asked for, only in value columns', () => {
    const table = timeSeriesTable({ seed: 4, entityCount: 3, yearCount: 5, missing: 4 });
    const blank = table.rows.flatMap((row) =>
      Object.entries(row).filter(([, cell]) => cell === null),
    );
    expect(blank).toHaveLength(4);
    expect(new Set(blank.map(([heading]) => heading))).toEqual(new Set([table.columns[2]]));
    expect(table.csv.split('\n').filter((line) => line.endsWith(','))).toHaveLength(4);
  });

  it('leaves no blank cell unless asked', () => {
    const cells = Object.values(BUILDERS).flatMap((build) => build(9).rows.flatMap(Object.values));
    expect(cells).not.toContain(null);
  });

  it('refuses to blank more cells than a table can spare', () => {
    expect(() => rankingTable({ seed: 1, count: 3, missing: 3 })).toThrow(
      'A table of 3 rows can leave at most 2 value cells blank, not 3.',
    );
  });
});

describe('time series', () => {
  it('honors the places, years and measure a test pins', () => {
    const table = timeSeriesTable({
      seed: 8,
      measure: 'unemployment',
      entityNames: ['Ohio', 'Texas'],
      yearCount: 3,
      lastYear: 2022,
    });
    expect(table.columns).toEqual(['Year', 'State', 'Unemployment rate']);
    expect(table.rows.map(({ Year, State }) => [Year, State])).toEqual([
      ['2020', 'Ohio'],
      ['2021', 'Ohio'],
      ['2022', 'Ohio'],
      ['2020', 'Texas'],
      ['2021', 'Texas'],
      ['2022', 'Texas'],
    ]);
    expect(table.text.title).toBe('Unemployment rate by state, 2020 to 2022');
    expect(table.text.source).toBe('Bureau of Labor Statistics');
    expect(table.roles).toEqual({
      labels: ['Year'],
      values: ['Unemployment rate'],
      groupBy: ['State'],
    });
  });

  it('is one series with no group when it covers one place', () => {
    const table = timeSeriesTable({ seed: 8, entityCount: 1 });
    expect(table.roles.groupBy).toBeUndefined();
    expect(table.text.title).toMatch(/ in [A-Z][a-z ]+, 2015 to 2024$/);
  });

  it.each(MEASURE_NAMES)('keeps %s inside a believable range for every seed', (name) => {
    const measure = MEASURES[name];
    const ceiling = measure.ceiling ?? measure.high * 1.6;
    for (let seed = 1; seed <= 12; seed++) {
      const table = timeSeriesTable({ seed, measure: name, entityCount: 5, yearCount: 12 });
      for (const row of table.rows) {
        const value = row[measure.name] as number;
        expect(value).toBeGreaterThanOrEqual(measure.low * 0.6);
        expect(value).toBeLessThanOrEqual(ceiling);
      }
    }
  });

  it.each(['income', 'housing'] as const)(
    'trends %s upward over ten years in every place',
    (name) => {
      for (let seed = 1; seed <= 10; seed++) {
        const table = timeSeriesTable({ seed, measure: name, entityCount: 4, yearCount: 10 });
        for (let place = 0; place < 4; place++) {
          const series = table.rows
            .slice(place * 10, place * 10 + 10)
            .map((row) => row[MEASURES[name].name] as number);
          expect(series[9]).toBeGreaterThan(series[0]);
        }
      }
    },
  );

  it('refuses more places than exist', () => {
    expect(() => timeSeriesTable({ entityCount: 52 })).toThrow(
      'Only 51 states are available, not 52.',
    );
  });
});

describe('rankings, breakdowns and parts', () => {
  it('sorts a ranking largest first, smallest first or as drawn', () => {
    const column = 'Median home price';
    const values = (order: 'descending' | 'ascending' | 'unsorted') =>
      rankingTable({ seed: 6, measure: 'housing', order }).rows.map((row) => row[column] as number);
    expect(values('descending')).toEqual([...values('descending')].sort((a, b) => b - a));
    expect(values('ascending')).toEqual([...values('ascending')].sort((a, b) => a - b));
    expect([...values('unsorted')].sort((a, b) => a - b)).toEqual(values('ascending'));
    expect(values('unsorted')).not.toEqual(values('descending'));
  });

  it('splits each place into sectors that add up to 100', () => {
    const table = breakdownTable({ seed: 2, count: 5 });
    expect(table.rows).toHaveLength(15);
    for (let place = 0; place < 5; place++) {
      const shares = table.rows
        .slice(place * 3, place * 3 + 3)
        .map((row) => row['Share of output (%)'] as number);
      expect(Math.round(shares.reduce((sum, share) => sum + share, 0) * 10) / 10).toBe(100);
      expect(
        new Set(table.rows.slice(place * 3, place * 3 + 3).map((row) => row.Country)).size,
      ).toBe(1);
    }
    expect(table.rows.slice(0, 3).map((row) => row.Sector)).toEqual([
      'Agriculture',
      'Industry',
      'Services',
    ]);
  });

  it('adds poll support to 100 and seats to 435, with Undecided last', () => {
    const support = pollTable({ seed: 3, optionCount: 5 });
    const seats = pollTable({ seed: 3, measure: 'seats' });
    const total = (table: GeneratedTable) =>
      table.rows.reduce((sum, row) => sum + (row[table.columns[1]] as number), 0);
    expect(Math.round(total(support) * 10) / 10).toBe(100);
    expect(total(seats)).toBe(435);
    expect(support.rows.map((row) => row.Party)).toEqual([
      'Democratic',
      'Republican',
      'Independent',
      'Libertarian',
      'Undecided',
    ]);
    expect(support.rows.at(-1)?.Party).toBe('Undecided');
    expect(() => pollTable({ optionCount: 7 })).toThrow('A poll lists 2 to 6 options, not 7.');
  });

  it('gives a budget a line per department and fiscal year that grows', () => {
    const table = budgetTable({ seed: 5, departmentCount: 4, yearCount: 3, lastYear: 2025 });
    expect(table.rows).toHaveLength(12);
    expect(table.rows.slice(0, 3).map((row) => row['Fiscal year'])).toEqual([
      'FY2023',
      'FY2024',
      'FY2025',
    ]);
    const first = table.rows.slice(0, 3).map((row) => row['Budget ($ millions)'] as number);
    expect(first[2]).toBeGreaterThan(first[0]);
  });

  it('draws a range between two years that moves the way the measure does', () => {
    const table = rangeTable({ seed: 4, count: 6, fromYear: 2000, toYear: 2020 });
    expect(table.columns).toEqual(['Country', 'Life expectancy 2000', 'Life expectancy 2020']);
    for (const row of table.rows) {
      expect(row['Life expectancy 2020'] as number).toBeGreaterThan(
        row['Life expectancy 2000'] as number,
      );
    }
  });

  it('draws a distribution that bunches near the typical value with a long tail', () => {
    const values = distributionTable({ seed: 1, count: 400 }).rows.map(
      (row) => row['Commute time (minutes)'] as number,
    );
    const sorted = [...values].sort((a, b) => a - b);
    expect(values).toHaveLength(400);
    expect(sorted[200]).toBeGreaterThan(15);
    expect(sorted[200]).toBeLessThan(40);
    expect(sorted.at(-1)).toBeGreaterThan(sorted[200] * 2);
  });

  it('plots countries with a region, two measures and a size', () => {
    const table = scatterTable({ seed: 1, count: 10 });
    expect(table.rows).toHaveLength(10);
    expect(new Set(table.rows.map((row) => row.Country)).size).toBe(10);
    expect(table.columns).toEqual([
      'Country',
      'Region',
      'GDP per person ($ thousands)',
      'Life expectancy (years)',
      'Population (millions)',
    ]);
    for (const row of table.rows) {
      expect(row['Life expectancy (years)'] as number).toBeGreaterThan(50);
      expect(row['Life expectancy (years)'] as number).toBeLessThan(90);
    }
  });
});

describe('places', () => {
  const sets = {
    'us-states': ALL_US_STATES,
    'us-counties': ALL_US_COUNTIES,
    'world-countries': ALL_WORLD_COUNTRIES,
    'europe-countries': ALL_EUROPE_COUNTRIES,
  } as const;

  it.each(Object.keys(sets) as (keyof typeof sets)[])(
    '%s: every place in the table finds its region, written as a name, a code or an id',
    (geography) => {
      for (const place of ['name', 'code', 'id'] as const) {
        const table = placesTable({ geography, place });
        const index = featureIndex(sets[geography].geo);
        const { keys, report } = matchRegions(
          table.rows,
          { columns: table.place?.columns ?? [] },
          index,
        );
        expect(
          keys.every((key) => key !== null),
          `${geography} written as ${place}`,
        ).toBe(true);
        expect(new Set(keys).size).toBe(table.rows.length);
        expect(report.unmatched).toEqual([]);
      }
    },
  );

  it('covers every state and DC, every listed county and country', () => {
    expect(placesTable({ place: 'id' }).rows.map((row) => row.FIPS)).toEqual(
      STATE_PLACES.map(({ fips }) => fips),
    );
    expect(
      placesTable({ geography: 'us-counties', place: 'id' }).rows.map((row) => row.FIPS),
    ).toEqual(COUNTY_PLACES.map(({ fips }) => fips));
    expect(
      placesTable({ geography: 'world-countries', place: 'code' }).rows.map((row) => row.ISO3),
    ).toEqual(COUNTRY_PLACES.map(({ iso3 }) => iso3));
    expect(placesTable({ geography: 'europe-countries' }).rows.map((row) => row.Country)).toEqual(
      COUNTRY_PLACES.filter(({ europe }) => europe).map(({ name }) => name),
    );
  });

  it('keeps a FIPS code as text with its leading zero', () => {
    const table = placesTable({ place: 'id' });
    expect(table.rows.map((row) => row.FIPS).slice(0, 4)).toEqual(['01', '02', '04', '05']);
    expect(table.rows.every((row) => typeof row.FIPS === 'string' && row.FIPS.length === 2)).toBe(
      true,
    );
  });

  it('writes a county with its state, as a county needs two columns to be unambiguous', () => {
    const table = placesTable({ geography: 'us-counties', count: 3 });
    expect(table.columns).toEqual(['County', 'State', 'Unemployment rate']);
    expect(table.place).toEqual({ geography: 'us-counties', columns: ['County', 'State'] });
    expect(table.rows.every((row) => String(row.County).endsWith(' County'))).toBe(true);
  });

  it('draws a subset of places when a count is pinned, and refuses more than exist', () => {
    expect(placesTable({ count: 7 }).rows).toHaveLength(7);
    expect(() => placesTable({ count: 60 })).toThrow('Only 51 state places are available, not 60.');
  });

  it('sizes a population measure by the real place', () => {
    const table = placesTable({ measure: 'population', place: 'code' });
    const texas = table.rows.find((row) => row.State === 'TX');
    expect(texas?.Population as number).toBeGreaterThan(28_000_000);
    expect(texas?.Population as number).toBeLessThan(33_000_000);
  });

  it('lists cities by size with their coordinates, and never blanks a coordinate', () => {
    const table = citiesTable({ seed: 2, count: 10, missing: 5 });
    const people = table.rows.map((row) => row.Population as number | null);
    expect(table.rows).toHaveLength(10);
    expect(
      table.rows.every(
        (row) => typeof row.Latitude === 'number' && typeof row.Longitude === 'number',
      ),
    ).toBe(true);
    expect(people.filter((value) => value === null)).toHaveLength(5);
  });
});

describe('themes', () => {
  it('names a house theme after a local paper and builds it on a built-in theme', () => {
    const theme = themeFixture({ seed: 4, base: 'broadsheet' });
    expect(theme).toMatchObject({
      format: 'openstudio-theme',
      version: 1,
      fonts: [],
      footer: { attribution: false },
    });
    expect(theme.id).toBe(theme.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
    expect(theme).toEqual(themeFixture({ seed: 4, base: 'broadsheet' }));
    expect(themeFixture({ seed: 5 }).name).not.toBe(theme.name);
  });

  it('honors a pinned name', () => {
    expect(themeFixture({ name: 'Riverside Courier' })).toMatchObject({
      id: 'riverside-courier',
      name: 'Riverside Courier',
    });
  });
});
