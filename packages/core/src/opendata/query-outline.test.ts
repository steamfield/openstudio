import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { ProjectFormatError } from '../errors';
import { newProject, serializeProject } from '../project';
import { parseEnvelope } from '../project-format/parse';
import type { DataOrigin } from '../project-format/types';
import { outlineQuery } from './query-outline';

/** The outline of a query as an author sees it on a data plan: sources, filters, grouping, ordering, limit. */

const EMPTY = { sources: [], filters: [], grouping: [], ordering: [] };

/**
 * Query shapes the outline must not misread (quoted names, BETWEEN, CASE, subqueries, semicolons,
 * set operations, odd limits), and the refusal sentences for a bad saved data origin.
 */

const EMPTY_OUTLINE = { sources: [], filters: [], grouping: [], ordering: [] };

/** A version 2 file as this build saves it, read back as JSON. */
function savedFile(): Record<string, unknown> {
  return JSON.parse(serializeProject(newProject(revenueSpec)));
}

const validOrigin: DataOrigin = {
  kind: 'opendata',
  title: 'US GDP by year',
  datasets: ['fred/gdp'],
  sql: 'SELECT year, value FROM fred/gdp',
  params: [],
  retrievedAt: '2026-12-02T09:30:00Z',
  url: 'https://www.opendata.ai/datasets/fred/gdp',
};

describe('outlining a query', () => {
  it('splits a WHERE on AND into one filter per condition', () => {
    expect(
      outlineQuery('SELECT year, value FROM fred/gdp WHERE year >= 2000 AND value > 0'),
    ).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['year >= 2000', 'value > 0'],
    });
  });

  it('lists the GROUP BY items split on commas', () => {
    expect(
      outlineQuery('SELECT region, year, SUM(value) FROM fred/gdp GROUP BY region, year'),
    ).toEqual({ ...EMPTY, sources: ['fred/gdp'], grouping: ['region', 'year'] });
  });

  it('keeps a comma inside a function call within one GROUP BY item', () => {
    expect(outlineQuery("SELECT 1 FROM fred/gdp GROUP BY date_trunc('year', day), region")).toEqual(
      {
        ...EMPTY,
        sources: ['fred/gdp'],
        grouping: ["date_trunc('year', day)", 'region'],
      },
    );
  });

  it('reads ORDER BY and LIMIT from the outermost query, not a subquery', () => {
    const sql = `SELECT year, value FROM (SELECT year, value FROM fred/gdp ORDER BY value LIMIT 5)
      ORDER BY year DESC, value LIMIT 10`;
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      ordering: ['year DESC', 'value'],
      limit: 10,
    });
  });

  it('reads the sources inside a CTE and the main query once each, in first-seen order', () => {
    const sql = `WITH recent AS (SELECT * FROM fred/gdp WHERE year > 2000)
      SELECT r.year FROM recent r JOIN bls/cpi-u ON r.year = cpi.year
      WHERE r.year < 2020`;
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY,
      sources: ['fred/gdp', 'bls/cpi-u'],
      filters: ['r.year < 2020'],
    });
  });

  it('lists a source that repeats only once', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp a JOIN fred/gdp b ON a.year = b.year + 1')).toEqual(
      { ...EMPTY, sources: ['fred/gdp'] },
    );
  });

  it('lists a quoted view without its quotes and an unquoted dataset as written', () => {
    expect(
      outlineQuery('SELECT * FROM "bls/cpi-u:enriched" UNION ALL SELECT * FROM fred/gdp'),
    ).toEqual({ ...EMPTY, sources: ['bls/cpi-u:enriched', 'fred/gdp'] });
  });

  it('lists the sources of LEFT JOIN and JOIN ... ON', () => {
    const sql = `SELECT * FROM fred/gdp g
      LEFT JOIN bls/cpi-u c ON g.year = c.year
      JOIN "census/pop:annual" p ON p.year = g.year`;
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY,
      sources: ['fred/gdp', 'bls/cpi-u', 'census/pop:annual'],
    });
  });

  it('ignores keywords inside a string literal, including one with an escaped quote', () => {
    const sql = `SELECT * FROM fred/gdp WHERE note = 'it''s WHERE a AND b FROM x/y LIMIT 9' AND year > 1`;
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: [`note = 'it''s WHERE a AND b FROM x/y LIMIT 9'`, 'year > 1'],
    });
  });

  it('ignores keywords inside line and block comments', () => {
    const sql = `SELECT * FROM fred/gdp -- WHERE hidden AND FROM other/line
      /* WHERE hidden AND FROM other/block */ WHERE year > 1`;
    expect(outlineQuery(sql)).toEqual({ ...EMPTY, sources: ['fred/gdp'], filters: ['year > 1'] });
  });

  it('keeps an AND inside parentheses in one filter', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp WHERE (a AND b) OR c')).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['(a AND b) OR c'],
    });
  });

  it('collapses whitespace in a filter', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp WHERE\n   year   >\n\t2000')).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['year > 2000'],
    });
  });

  it('reads lowercase keywords', () => {
    expect(
      outlineQuery('select a from fred/gdp where a > 1 and b < 2 group by a order by a limit 3'),
    ).toEqual({
      sources: ['fred/gdp'],
      filters: ['a > 1', 'b < 2'],
      grouping: ['a'],
      ordering: ['a'],
      limit: 3,
    });
  });

  it('lists HAVING conditions after the WHERE conditions', () => {
    expect(
      outlineQuery(
        'SELECT region, SUM(v) FROM fred/gdp WHERE year > 2000 GROUP BY region HAVING SUM(v) > 10 AND COUNT(*) > 2',
      ),
    ).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['year > 2000', 'SUM(v) > 10', 'COUNT(*) > 2'],
      grouping: ['region'],
    });
  });

  it('gives no filters for a query without WHERE or HAVING', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp')).toEqual({ ...EMPTY, sources: ['fred/gdp'] });
  });

  it.each([
    ['a DROP statement', 'DROP TABLE x'],
    ['an empty string', ''],
  ])('outlines %s as empty with no limit', (_case, sql) => {
    expect(outlineQuery(sql)).toEqual(EMPTY);
  });
});

describe('binding query parameters in filters', () => {
  it('counts a SELECT placeholder before the filter placeholder', () => {
    expect(outlineQuery('SELECT ? FROM fred/gdp WHERE year = ?', [17, 2020])).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['year = 2020'],
    });
  });

  it('leaves question marks in literals and quoted identifiers unchanged', () => {
    expect(outlineQuery(`SELECT "?" FROM fred/gdp WHERE note = '?' AND year = ?`, [2020])).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ["note = '?'", 'year = 2020'],
    });
  });

  it('quotes text values and escapes apostrophes', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp WHERE name = ?', ["O'Brien"])).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ["name = 'O''Brien'"],
    });
  });

  it('renders null and boolean values as SQL literals', () => {
    expect(
      outlineQuery('SELECT * FROM fred/gdp WHERE a = ? AND b = ? AND c = ?', [null, true, false]),
    ).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['a = NULL', 'b = TRUE', 'c = FALSE'],
    });
  });

  it('leaves a missing value as a placeholder', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp WHERE a = ? AND b = ?', [7])).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['a = 7', 'b = ?'],
    });
  });

  it('counts placeholders in a CTE and JOIN before an unspaced filter', () => {
    const sql =
      'WITH q AS (SELECT ? FROM fred/gdp) SELECT * FROM q JOIN bls/cpi ON bls/cpi.x=? WHERE year>=?';
    expect(outlineQuery(sql, [1, 2, 2020])).toEqual({
      ...EMPTY,
      sources: ['fred/gdp', 'bls/cpi'],
      filters: ['year>=2020'],
    });
  });
});

it('binds parameters across filters, grouping, ordering and the row limit', () => {
  expect(
    outlineQuery(
      'SELECT ? FROM fred/gdp WHERE year >= ? GROUP BY CASE WHEN state = ? THEN state ELSE ? END ORDER BY CASE WHEN state = ? THEN 0 ELSE 1 END LIMIT ?',
      [1, 2000, 'Iowa', 'Other', 'Illinois', 10],
    ),
  ).toEqual({
    sources: ['fred/gdp'],
    filters: ['year >= 2000'],
    grouping: ["CASE WHEN state = 'Iowa' THEN state ELSE 'Other' END"],
    ordering: ["CASE WHEN state = 'Illinois' THEN 0 ELSE 1 END"],
    limit: 10,
  });
});

it('reports a bound zero limit as zero rows', () => {
  expect(outlineQuery('SELECT * FROM fred/gdp LIMIT ?', [0])).toEqual({
    ...EMPTY,
    sources: ['fred/gdp'],
    limit: 0,
  });
});

it.each([
  -1,
  1.5,
  '10',
  null,
  true,
  Number.POSITIVE_INFINITY,
  Number.NaN,
])('omits a bound limit that is not a finite non-negative integer: %s', (value) => {
  expect(outlineQuery('SELECT * FROM fred/gdp LIMIT ?', [value])).toEqual({
    ...EMPTY,
    sources: ['fred/gdp'],
  });
});

describe('outlining unusual queries', () => {
  it('keeps the AND of a BETWEEN inside its filter and splits the next one', () => {
    expect(
      outlineQuery('SELECT * FROM fred/gdp WHERE year BETWEEN 2000 AND 2010 AND value > 0'),
    ).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
      filters: ['year BETWEEN 2000 AND 2010', 'value > 0'],
    });
  });

  it('does not start a clause from a keyword inside a quoted column name', () => {
    expect(outlineQuery('SELECT "WHERE", "a AND b" FROM fred/gdp WHERE "FROM" > 1')).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
      filters: ['"FROM" > 1'],
    });
  });

  it('reads filters, grouping and ordering only from the outermost query', () => {
    const sql = `SELECT * FROM (SELECT * FROM fred/gdp WHERE inner_a > 1 GROUP BY inner_g ORDER BY inner_o)
      WHERE outer_a > 2`;
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
      filters: ['outer_a > 2'],
    });
  });

  it('reports no limit when LIMIT is not a plain number, and stops the limit at OFFSET', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp LIMIT ?')).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
    });
    expect(outlineQuery('SELECT * FROM fred/gdp LIMIT 10 OFFSET 5')).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
      limit: 10,
    });
  });

  it('reads an unterminated string or comment as running to the end without throwing', () => {
    expect(outlineQuery("SELECT * FROM fred/gdp WHERE a = 'open FROM x/y")).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
      filters: ["a = 'open FROM x/y"],
    });
    expect(outlineQuery('SELECT * FROM fred/gdp /* open WHERE a')).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
    });
  });

  it('keeps the filter text of a comparison written without spaces', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp WHERE year>=2000 AND value<>0')).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
      filters: ['year>=2000', 'value<>0'],
    });
  });
});

describe('outlining statements, CASE, FROM lists, OR and set operations', () => {
  it.each<[string, string, { filters?: string[]; grouping?: string[]; limit?: number }]>([
    ['a LIMIT', 'SELECT * FROM fred/gdp LIMIT 10;', { limit: 10 }],
    ['a WHERE', 'SELECT * FROM fred/gdp WHERE year > 2000;', { filters: ['year > 2000'] }],
    ['a GROUP BY', 'SELECT * FROM fred/gdp GROUP BY state;', { grouping: ['state'] }],
    [
      'the first of two statements',
      'SELECT * FROM fred/gdp WHERE a > 1; SELECT * FROM bls/cpi-u WHERE b > 2',
      { filters: ['a > 1'] },
    ],
  ])('ends %s at the semicolon after it', (_case, sql, parts) => {
    expect(outlineQuery(sql)).toEqual({ ...EMPTY_OUTLINE, sources: ['fred/gdp'], ...parts });
  });

  it('keeps an AND inside CASE ... END in its filter and splits the next one', () => {
    const sql =
      'SELECT * FROM fred/gdp WHERE CASE WHEN a > 1 AND b < 2 THEN 1 ELSE 0 END = 1 AND year >= 2015';
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
      filters: ['CASE WHEN a > 1 AND b < 2 THEN 1 ELSE 0 END = 1', 'year >= 2015'],
    });
  });

  it('lists every source of a comma-separated FROM list, including one in a subquery', () => {
    const sql = `SELECT * FROM fred/gdp g, "bls/cpi-u:enriched" c, (SELECT * FROM census/pop p, hud/fmr f) s
      WHERE g.year = c.year`;
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp', 'bls/cpi-u:enriched', 'census/pop', 'hud/fmr'],
      filters: ['g.year = c.year'],
    });
  });

  it('does not read a comma outside a FROM list as a source', () => {
    expect(outlineQuery('SELECT a, fred/x FROM fred/gdp WHERE b IN (1, hud/y)')).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
      filters: ['b IN (1, hud/y)'],
    });
  });

  it('keeps a WHERE with a top-level OR as one filter', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp WHERE a = 1 OR b = 2 AND c = 3')).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
      filters: ['a = 1 OR b = 2 AND c = 3'],
    });
  });

  it('splits a WHERE whose only OR is inside parentheses', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp WHERE (a = 1 OR b = 2) AND c = 3')).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp'],
      filters: ['(a = 1 OR b = 2)', 'c = 3'],
    });
  });

  it('gives a set operation no filters or grouping, and ordering and limit from its end', () => {
    const sql = `SELECT state FROM fred/gdp WHERE a > 1 GROUP BY state ORDER BY state LIMIT 3
      UNION ALL SELECT state FROM bls/cpi-u WHERE b > 2 GROUP BY state
      ORDER BY state DESC LIMIT 5`;
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY_OUTLINE,
      sources: ['fred/gdp', 'bls/cpi-u'],
      ordering: ['state DESC'],
      limit: 5,
    });
  });
});

describe('refusing a bad data origin', () => {
  it.each<[string, Record<string, unknown>, string]>([
    ['a kind other than opendata', { kind: 'csv' }, `"dataOrigin.kind" field must be 'opendata'.`],
    ['an empty title', { title: '' }, `"dataOrigin.title" field must be non-empty text.`],
    [
      'an empty datasets list',
      { datasets: [] },
      `"dataOrigin.datasets" field must be a non-empty list of dataset names.`,
    ],
    ['an empty sql', { sql: '' }, `"dataOrigin.sql" field must be the query text.`],
    ['a whitespace-only sql', { sql: ' \n\t' }, `"dataOrigin.sql" field must be the query text.`],
    [
      'a NaN param',
      { params: [Number.NaN] },
      `"dataOrigin.params" field must be a list of text, numbers, true, false or null.`,
    ],
    [
      'an Infinity param',
      { params: [1, Number.POSITIVE_INFINITY] },
      `"dataOrigin.params" field must be a list of text, numbers, true, false or null.`,
    ],
    [
      'a date without a time',
      { retrievedAt: '2026-12-02' },
      `"dataOrigin.retrievedAt" field must be a date and time such as 2026-12-02T09:30:00Z.`,
    ],
    ['an ftp url', { url: 'ftp://x' }, `"dataOrigin.url" field must be an http or https address.`],
  ])('refuses %s, saying what the field must be', (_case, change, expected) => {
    const open = () => parseEnvelope({ ...savedFile(), dataOrigin: { ...validOrigin, ...change } });
    expect(open).toThrow(new ProjectFormatError(`The project's ${expected}`));
  });
});
