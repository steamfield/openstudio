import { describe, expect, it } from 'vitest';
import { outlineQuery } from './query-outline';

/** The outline of a query as an author sees it on a data plan: sources, filters, grouping, ordering, limit. */

const EMPTY = { sources: [], filters: [], grouping: [], ordering: [] };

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
