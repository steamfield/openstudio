import { describe, expect, it } from 'vitest';
import { outlineQuery } from './query-outline';

/** Query shapes the outline must not misread: quoted names, BETWEEN, subqueries and odd limits. */

const EMPTY = { sources: [], filters: [], grouping: [], ordering: [] };

describe('outlining unusual queries', () => {
  it('keeps the AND of a BETWEEN inside its filter and splits the next one', () => {
    expect(
      outlineQuery('SELECT * FROM fred/gdp WHERE year BETWEEN 2000 AND 2010 AND value > 0'),
    ).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['year BETWEEN 2000 AND 2010', 'value > 0'],
    });
  });

  it('does not start a clause from a keyword inside a quoted column name', () => {
    expect(outlineQuery('SELECT "WHERE", "a AND b" FROM fred/gdp WHERE "FROM" > 1')).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['"FROM" > 1'],
    });
  });

  it('reads filters, grouping and ordering only from the outermost query', () => {
    const sql = `SELECT * FROM (SELECT * FROM fred/gdp WHERE inner_a > 1 GROUP BY inner_g ORDER BY inner_o)
      WHERE outer_a > 2`;
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['outer_a > 2'],
    });
  });

  it('reports no limit when LIMIT is not a plain number, and stops the limit at OFFSET', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp LIMIT ?')).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
    });
    expect(outlineQuery('SELECT * FROM fred/gdp LIMIT 10 OFFSET 5')).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      limit: 10,
    });
  });

  it('reads an unterminated string or comment as running to the end without throwing', () => {
    expect(outlineQuery("SELECT * FROM fred/gdp WHERE a = 'open FROM x/y")).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ["a = 'open FROM x/y"],
    });
    expect(outlineQuery('SELECT * FROM fred/gdp /* open WHERE a')).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
    });
  });

  it('keeps the filter text of a comparison written without spaces', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp WHERE year>=2000 AND value<>0')).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['year>=2000', 'value<>0'],
    });
  });
});
