import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { ProjectFormatError } from '../errors';
import { newProject, serializeProject } from '../project';
import { parseEnvelope } from '../project-format/parse';
import type { DataOrigin } from '../project-format/types';
import { outlineQuery } from './query-outline';

/**
 * Query shapes the outline must not misread (quoted names, BETWEEN, CASE, subqueries, semicolons,
 * set operations, odd limits), and the refusal sentences for a bad saved data origin.
 */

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
    expect(outlineQuery(sql)).toEqual({ ...EMPTY, sources: ['fred/gdp'], ...parts });
  });

  it('keeps an AND inside CASE ... END in its filter and splits the next one', () => {
    const sql =
      'SELECT * FROM fred/gdp WHERE CASE WHEN a > 1 AND b < 2 THEN 1 ELSE 0 END = 1 AND year >= 2015';
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['CASE WHEN a > 1 AND b < 2 THEN 1 ELSE 0 END = 1', 'year >= 2015'],
    });
  });

  it('lists every source of a comma-separated FROM list, including one in a subquery', () => {
    const sql = `SELECT * FROM fred/gdp g, "bls/cpi-u:enriched" c, (SELECT * FROM census/pop p, hud/fmr f) s
      WHERE g.year = c.year`;
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY,
      sources: ['fred/gdp', 'bls/cpi-u:enriched', 'census/pop', 'hud/fmr'],
      filters: ['g.year = c.year'],
    });
  });

  it('does not read a comma outside a FROM list as a source', () => {
    expect(outlineQuery('SELECT a, fred/x FROM fred/gdp WHERE b IN (1, hud/y)')).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['b IN (1, hud/y)'],
    });
  });

  it('keeps a WHERE with a top-level OR as one filter', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp WHERE a = 1 OR b = 2 AND c = 3')).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['a = 1 OR b = 2 AND c = 3'],
    });
  });

  it('splits a WHERE whose only OR is inside parentheses', () => {
    expect(outlineQuery('SELECT * FROM fred/gdp WHERE (a = 1 OR b = 2) AND c = 3')).toEqual({
      ...EMPTY,
      sources: ['fred/gdp'],
      filters: ['(a = 1 OR b = 2)', 'c = 3'],
    });
  });

  it('gives a set operation no filters or grouping, and ordering and limit from its end', () => {
    const sql = `SELECT state FROM fred/gdp WHERE a > 1 GROUP BY state ORDER BY state LIMIT 3
      UNION ALL SELECT state FROM bls/cpi-u WHERE b > 2 GROUP BY state
      ORDER BY state DESC LIMIT 5`;
    expect(outlineQuery(sql)).toEqual({
      ...EMPTY,
      sources: ['fred/gdp', 'bls/cpi-u'],
      ordering: ['state DESC'],
      limit: 5,
    });
  });
});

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
