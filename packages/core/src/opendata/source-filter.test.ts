/** Only direct time constraints on a single OpenData dataset can support a period. */
import { expect, it } from 'vitest';
import { fixture } from '../../test/assistant-fixtures';
import { queryOrigin } from './query-origin';
import { periodYears, sourceFacts } from './source-facts';

const select = 'SELECT * FROM fred/gdp';
function facts(sql: string, params: (string | number)[] = []) {
  const saved = queryOrigin({ sql, params }, 0);
  if (!saved.ok) throw Error(saved.reason);
  const facts = sourceFacts({ ...fixture('visits'), dataOrigin: saved.origin }, { accepted: true });
  if (!facts) throw Error('Expected OpenData facts');
  return facts;
}

it('ignores apparent periods in comments, strings, selected constants, dataset names and unrelated fields', () => {
  for (const sql of [
    `${select} -- WHERE year = 2024`,
    `${select} /* WHERE year = 2024 */`,
    `${select} /* outer /* inner */ WHERE year = 2024 -- */`,
    "SELECT 'WHERE year = 2024', 2024 FROM fred/gdp2024 WHERE value = 2024",
    `${select} WHERE note = 'year = 2024'`,
    `${select} WHERE model_year_code = 2024`,
  ]) {
    expect(facts(sql).filter, sql).toEqual({ kind: 'unavailable', reason: 'notStated' });
  }
});
it('rejects an OR branch even when the first predicate looks conclusive', () => {
  expect(facts(`${select} WHERE year = 2024 OR state = 'Hawaii'`).filter).toEqual({
    kind: 'unavailable',
    reason: 'ambiguous',
  });
});
it('rejects aliases, indirect reads, multiple statements and ambiguous or malformed filters', () => {
  for (const sql of [
    'SELECT value AS year FROM fred/gdp WHERE year = 2024',
    'SELECT 2024 year FROM fred/gdp WHERE year = 2024',
    `${select} g WHERE g.year = 2024`,
    `${select} JOIN fred/other USING(id) WHERE year = 2024`,
    `${select}, fred/other WHERE year = 2024`,
    `${select} WHERE year = 2024 AND id IN (SELECT id FROM fred/other)`,
    `WITH a AS (${select}) SELECT * FROM a WHERE year = 2024`,
    ...['UNION ALL', 'EXCEPT', 'INTERSECT', ';'].map(
      (op) => `${select} WHERE year = 2024 ${op} ${select}`,
    ),
    ...[
      'NOT year = 2024',
      'year NOT IN (2024)',
      'year = ?',
      'year = 2024 AND id = ?',
      'year >= 2020',
      "year = 2024 AND date = '2024-05-01'",
      "date = '2023-02-29'",
      'year = 2024 AND year <> 2024',
      'year = 2024 + 1',
      'date = 2024-01-01',
      'year = 2024 AND id = 1 OR-1 = -1',
      'year IN (2024, NULL)',
      'year = 2024 AND (year = 2023 OR year = 2024)',
      'year = 2024 AND id = 1 OR id = 2',
    ].map((condition) => `${select} WHERE ${condition}`),
  ])
    expect(facts(sql).filter, sql).toEqual({ kind: 'unavailable', reason: 'ambiguous' });
});
it('intersects bound lists and BETWEEN without filling gaps or counting quoted placeholders', () => {
  const period = facts(
    `SELECT ? AS label FROM "fred/gdp:annual" WHERE name='?' AND "year" IN (?,2024,2021) AND year BETWEEN 2022 AND ? ORDER BY year`,
    ['private', 2022, 2024],
  );
  expect(period.filter).toEqual({
    kind: 'verified',
    field: 'year',
    coverage: { kind: 'values', values: ['2022', '2024'] },
  });
  expect(periodYears(period)).toEqual(['2022', '2024']);
});
it('preserves exclusive limits and uses only inclusive endpoints as evidence', () => {
  const period = facts(
    `${select} WHERE date >= DATE '2020-02-29' AND date < ? AND date > '2019-01-01'`,
    ['2024-01-01'],
  );
  expect(period.filter).toEqual({
    kind: 'verified',
    field: 'date',
    coverage: { kind: 'range', from: '2020-02-29', to: '2024-01-01', bounds: '[)' },
  });
  expect(periodYears(period)).toEqual(['2020']);
  expect(periodYears(facts(`${select} WHERE year > 2018 AND year <= 2021`))).toEqual(['2021']);
});
it('rejects contradictory equalities, disjoint lists and empty calendar ranges', () => {
  for (const condition of [
    'year = 2024 AND year = 2023',
    'year IN (2022,2024) AND year BETWEEN 2023 AND 2023',
    'year > 2022 AND year < 2023',
    "date > '2024-02-29' AND date < '2024-03-01'",
  ]) {
    expect(facts(`${select} WHERE ${condition}`).filter, condition).toEqual({
      kind: 'unavailable',
      reason: 'conflicting',
    });
  }
});
