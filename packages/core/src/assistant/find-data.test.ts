import { describe, expect, it } from 'vitest';
import { OperationInputError } from '../operations/types';
import {
  isDatasetRef,
  parseDescribeDatasetInput,
  parseFindDatasetsInput,
  parsePreviewQueryInput,
  parseProposeDataInput,
} from './find-data';

function refusal(parse: () => unknown): string {
  try {
    parse();
  } catch (error) {
    expect(error).toBeInstanceOf(OperationInputError);
    return (error as Error).message;
  }
  throw new Error('Expected the input to be refused.');
}

const PROPOSAL = {
  sql: 'SELECT state, avg(fmr_2br) AS rent FROM hud/fair-market-rents WHERE year = ? GROUP BY 1',
  params: [2024],
  title: 'Two-bedroom rent by state, 2024',
  description: 'Averages county rents up to each state for 2024.',
  dataset: 'hud/fair-market-rents',
};

describe('find_datasets input', () => {
  it('trims each query and keeps their order', () => {
    expect(parseFindDatasetsInput({ queries: ['  median rent by state ', 'gdp'] })).toEqual({
      queries: ['median rent by state', 'gdp'],
    });
  });

  it('accepts five queries of 200 characters and refuses a sixth or a 201st character', () => {
    const long = 'a'.repeat(200);
    expect(parseFindDatasetsInput({ queries: Array(5).fill(long) }).queries).toHaveLength(5);
    expect(refusal(() => parseFindDatasetsInput({ queries: Array(6).fill('x') }))).toBe(
      '“queries” must be a list of 1 to 5 search phrases.',
    );
    expect(refusal(() => parseFindDatasetsInput({ queries: ['ok', `${long}b`] }))).toBe(
      '“queries.1” must be 1 to 200 characters.',
    );
  });

  it('refuses an empty list, a non-list, whitespace and non-text items', () => {
    expect(refusal(() => parseFindDatasetsInput({ queries: [] }))).toBe(
      '“queries” must be a list of 1 to 5 search phrases.',
    );
    expect(refusal(() => parseFindDatasetsInput({ queries: 'gdp' }))).toBe(
      '“queries” must be a list of 1 to 5 search phrases.',
    );
    expect(refusal(() => parseFindDatasetsInput({ queries: ['gdp', '   '] }))).toBe(
      '“queries.1” must be 1 to 200 characters.',
    );
    expect(refusal(() => parseFindDatasetsInput({ queries: [3] }))).toBe(
      '“queries.0” must be text.',
    );
    expect(refusal(() => parseFindDatasetsInput(['gdp']))).toBe('The input must be an object.');
  });
});

describe('dataset references', () => {
  it('accepts provider/slug and refuses everything else', () => {
    expect(
      [
        'hud/fair-market-rents',
        'bls/cpi-u',
        'census/acs_5yr.2023',
        'hud',
        'hud/',
        '../x',
        'hud/a:latest',
        '/x',
        'a/b/c',
      ].map((ref) => [ref, isDatasetRef(ref)]),
    ).toEqual([
      ['hud/fair-market-rents', true],
      ['bls/cpi-u', true],
      ['census/acs_5yr.2023', true],
      ['hud', false],
      ['hud/', false],
      ['../x', false],
      ['hud/a:latest', false],
      ['/x', false],
      ['a/b/c', false],
    ]);
    expect(isDatasetRef(`a/${'b'.repeat(198)}`)).toBe(true);
    expect(isDatasetRef(`a/${'b'.repeat(199)}`)).toBe(false);
  });

  it('describe_dataset trims a valid reference and refuses a view or a missing one', () => {
    expect(parseDescribeDatasetInput({ dataset: ' hud/fair-market-rents ' })).toEqual({
      dataset: 'hud/fair-market-rents',
    });
    const message =
      '“dataset” must be a dataset reference such as hud/fair-market-rents, as find_datasets returned it.';
    expect(
      refusal(() => parseDescribeDatasetInput({ dataset: 'hud/fair-market-rents:latest' })),
    ).toBe(message);
    expect(refusal(() => parseDescribeDatasetInput({}))).toBe(message);
  });
});

describe('preview_query input', () => {
  it('trims the SQL and description and defaults params to none', () => {
    expect(
      parsePreviewQueryInput({ sql: ' SELECT 1 ', description: ' Checks the years. ' }),
    ).toEqual({
      sql: 'SELECT 1',
      params: [],
      description: 'Checks the years.',
    });
  });

  it('accepts text, finite numbers, booleans and null as params and refuses anything else by index', () => {
    expect(
      parsePreviewQueryInput({
        sql: 'SELECT ?',
        params: ['CA', 2024, 1.5, true, null],
        description: 'x',
      }).params,
    ).toEqual(['CA', 2024, 1.5, true, null]);
    const message = (index: number) =>
      `“params.${index}” must be text, a finite number, true, false or null.`;
    expect(
      refusal(() =>
        parsePreviewQueryInput({ sql: 's', params: ['a', { a: 1 }], description: 'x' }),
      ),
    ).toBe(message(1));
    expect(
      refusal(() => parsePreviewQueryInput({ sql: 's', params: [[1]], description: 'x' })),
    ).toBe(message(0));
    expect(
      refusal(() => parsePreviewQueryInput({ sql: 's', params: [Number.NaN], description: 'x' })),
    ).toBe(message(0));
    expect(
      refusal(() => parsePreviewQueryInput({ sql: 's', params: 'CA', description: 'x' })),
    ).toBe('“params” must be a list.');
  });

  it('accepts 50 params and refuses 51', () => {
    expect(
      parsePreviewQueryInput({ sql: 's', params: Array(50).fill(1), description: 'x' }).params,
    ).toHaveLength(50);
    expect(
      refusal(() =>
        parsePreviewQueryInput({ sql: 's', params: Array(51).fill(1), description: 'x' }),
      ),
    ).toBe('“params” must have at most 50 values; it has 51.');
  });

  it('holds the SQL to 20,000 characters and the description to 300', () => {
    expect(
      parsePreviewQueryInput({ sql: 's'.repeat(20_000), description: 'd'.repeat(300) }).sql,
    ).toHaveLength(20_000);
    expect(
      refusal(() => parsePreviewQueryInput({ sql: 's'.repeat(20_001), description: 'x' })),
    ).toBe('“sql” must be 1 to 20000 characters; it has 20001.');
    expect(refusal(() => parsePreviewQueryInput({ sql: 's', description: 'd'.repeat(301) }))).toBe(
      '“description” must be 1 to 300 characters; it has 301.',
    );
  });

  it('refuses missing, non-text and whitespace-only fields by name', () => {
    expect(refusal(() => parsePreviewQueryInput({ description: 'x' }))).toBe('“sql” must be text.');
    expect(refusal(() => parsePreviewQueryInput({ sql: '  \n ', description: 'x' }))).toBe(
      '“sql” must contain more than spaces.',
    );
    expect(refusal(() => parsePreviewQueryInput({ sql: 's', description: 5 }))).toBe(
      '“description” must be text.',
    );
  });
});

describe('propose_data input', () => {
  it('reads every field', () => {
    expect(parseProposeDataInput(PROPOSAL)).toEqual(PROPOSAL);
  });

  it('holds the title to 120 characters and needs a dataset reference', () => {
    expect(parseProposeDataInput({ ...PROPOSAL, title: 't'.repeat(120) }).title).toHaveLength(120);
    expect(refusal(() => parseProposeDataInput({ ...PROPOSAL, title: 't'.repeat(121) }))).toBe(
      '“title” must be 1 to 120 characters; it has 121.',
    );
    expect(
      refusal(() => parseProposeDataInput({ ...PROPOSAL, dataset: 'fair-market-rents' })),
    ).toBe(
      '“dataset” must be a dataset reference such as hud/fair-market-rents, as find_datasets returned it.',
    );
  });
});

describe('dense line queries', () => {
  it.each([
    null,
    [],
    {},
    { x: 3, y: 'v' },
    { x: 'time', y: ' ' },
    { x: 'a', y: 'A' },
    { x: 'time', y: 'v', series: false },
    { x: 'time', y: 'v', series: 'time' },
    { x: 'x', y: 'v', points: 10 },
    { x: '\0', y: 'a' },
  ])('rejects invalid line settings %j before running SQL', (downsample) => {
    const input = { ...PROPOSAL, downsample };
    const message =
      '“downsample” needs distinct output column names for x, y and optionally series.';
    expect(refusal(() => parsePreviewQueryInput(input))).toBe(message);
    expect(refusal(() => parseProposeDataInput(input))).toBe(message);
  });

  it('quotes names, preserves parameters and saves the same full-range query shown for review', () => {
    const input = {
      ...PROPOSAL,
      sql: 'SELECT date, rate AS "Daily ""rate""" FROM example/data WHERE year >= ?;',
      downsample: { x: 'date', y: 'Daily "rate"' },
    };
    const expected = {
      sql: `WITH ordered_points AS (
  SELECT "date" AS px, "Daily ""rate""" AS py,
    row_number() OVER (ORDER BY "date", "Daily ""rate""") AS pos,
    count(*) OVER () AS n
  FROM (
SELECT date, rate AS "Daily ""rate""" FROM example/data WHERE year >= ?
  ) AS observations
), buckets AS (
  SELECT *, floor((pos - 1) * 125 / n) AS bin_id FROM ordered_points
), ranked_points AS (
  SELECT *,
    min(pos) OVER (PARTITION BY bin_id) AS first_pos,
    max(pos) OVER (PARTITION BY bin_id) AS last_pos,
    row_number() OVER (PARTITION BY bin_id ORDER BY py, pos) AS low_rank,
    row_number() OVER (PARTITION BY bin_id ORDER BY py DESC, pos) AS high_rank
  FROM buckets
)
SELECT px AS "date", py AS "Daily ""rate"""
FROM ranked_points
WHERE n <= 500 OR pos IN (first_pos, last_pos) OR low_rank = 1 OR high_rank = 1
ORDER BY pos`,
      params: [2024],
      description: `${PROPOSAL.description} Lines over 500 points keep the first, last, high and low in each interval.`,
    };
    expect(parsePreviewQueryInput(input)).toEqual(expected);
    expect(parseProposeDataInput(input)).toEqual({ ...PROPOSAL, ...expected });
  });
});

it('partitions time, size and extremes independently for each named series', () => {
  const proposal = parseProposeDataInput({
    ...PROPOSAL,
    sql: 'SELECT year, state, rent FROM hud/fair-market-rents',
    params: [],
    downsample: { x: 'year', y: 'rent', series: 'state' },
  });
  expect(proposal.sql).toBe(`WITH ordered_points AS (
  SELECT "year" AS px, "rent" AS py, "state" AS line_id,
    row_number() OVER (PARTITION BY "state" ORDER BY "year", "rent") AS pos,
    count(*) OVER (PARTITION BY "state") AS n
  FROM (
SELECT year, state, rent FROM hud/fair-market-rents
  ) AS observations
), buckets AS (
  SELECT *, floor((pos - 1) * 125 / n) AS bin_id FROM ordered_points
), ranked_points AS (
  SELECT *,
    min(pos) OVER (PARTITION BY line_id, bin_id) AS first_pos,
    max(pos) OVER (PARTITION BY line_id, bin_id) AS last_pos,
    row_number() OVER (PARTITION BY line_id, bin_id ORDER BY py, pos) AS low_rank,
    row_number() OVER (PARTITION BY line_id, bin_id ORDER BY py DESC, pos) AS high_rank
  FROM buckets
)
SELECT px AS "year", py AS "rent", line_id AS "state"
FROM ranked_points
WHERE n <= 500 OR pos IN (first_pos, last_pos) OR low_rank = 1 OR high_rank = 1
ORDER BY line_id, pos`);
});

it('refuses a query that would exceed the SQL limit after sampling', () => {
  expect(
    refusal(() =>
      parseProposeDataInput({
        ...PROPOSAL,
        sql: 'x'.repeat(20000),
        downsample: { x: 'date', y: 'rate' },
      }),
    ),
  ).toBe('Shorten the query to leave room for line sampling.');
});
