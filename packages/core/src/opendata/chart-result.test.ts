import { describe, expect, it } from 'vitest';
import { ImportRefusedError, ProjectFormatError } from '../errors';
import { parseProject, serializeProject } from '../project';
import { chartSnapshot } from './chart-result';

/**
 * Reading a pasted OpenData chart result into a reviewable snapshot: the approved drawing through
 * normal import, the datasets its query reads, and whether it claims to be complete.
 */

/** The drawing an OpenData chart result carries: a two-state, equally spaced Census income line. */
const spec = {
  mark: { type: 'line' },
  encoding: {
    x: { field: 'year', type: 'ordinal' },
    y: { field: 'median_income', type: 'quantitative', axis: { title: 'Median income · $' } },
    color: { field: 'state', type: 'nominal' },
  },
  chrome: { title: 'Median household income by state', source: 'U.S. Census Bureau' },
};

/** Four observations standing in for the Census replay's twelve, two states across two years. */
const data = [
  { state: 'Maryland', year: 2019, median_income: 86738 },
  { state: 'Maryland', year: 2021, median_income: 90203 },
  { state: 'Utah', year: 2019, median_income: 75780 },
  { state: 'Utah', year: 2021, median_income: 79449 },
];

/** The full wrapper the openchart tool returns, with a leading view tag, query and result metadata. */
function chartResult(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    _view: 'chart',
    spec,
    data,
    sql: "SELECT state, year, median_income FROM census/median-household-income WHERE state IN ('Maryland', 'Utah') ORDER BY state, year",
    sql_params: null,
    resultRef: 'result-9c1f',
    rowCount: 4,
    ...overrides,
  });
}

describe('reading an OpenData chart result', () => {
  it('imports the drawing, lists its datasets, and marks completeness unknown', () => {
    const snapshot = chartSnapshot(chartResult());
    if (!snapshot) throw new Error('expected a chart snapshot');

    expect(snapshot).toEqual({
      project: parseProject(JSON.stringify({ ...spec, data })),
      datasets: ['census/median-household-income'],
      filters: ["state IN ('Maryland', 'Utah')"],
      completeness: 'unknown',
    });
  });

  it('preserves the title, source credit and axis choice in the saved spec', () => {
    const snapshot = chartSnapshot(chartResult());
    expect(snapshot?.project.spec.chrome).toEqual({
      title: 'Median household income by state',
      source: 'U.S. Census Bureau',
    });
    expect(
      (snapshot?.project.spec as { encoding: { x: unknown } } | undefined)?.encoding.x,
    ).toEqual({
      field: 'year',
      type: 'ordinal',
    });
    expect(snapshot?.project.source).toEqual(data);
  });

  it('keeps the query, parameters, result reference and view tag out of the project', () => {
    const snapshot = chartSnapshot(chartResult());
    if (!snapshot) throw new Error('expected a chart snapshot');
    expect(snapshot.project).not.toHaveProperty('dataOrigin');
    expect(JSON.stringify(snapshot.project)).not.toMatch(
      /"sql"|sql_params|resultRef|_view|rowCount|SELECT /,
    );
  });

  it('names the dataset from an explicit field when the result has no query', () => {
    const snapshot = chartSnapshot(
      chartResult({ sql: undefined, dataset: 'census/median-household-income' }),
    );
    expect(snapshot?.datasets).toEqual(['census/median-household-income']);
  });

  it('reports completeness as complete only when the result declares it is not truncated', () => {
    expect(chartSnapshot(chartResult({ truncated: false }))?.completeness).toBe('complete');
  });
});

describe('leaving other pasted documents to ordinary import', () => {
  it('returns undefined for a raw OpenChart spec', () => {
    expect(chartSnapshot(JSON.stringify({ ...spec, data }))).toBeUndefined();
  });

  it('leaves a raw drawing with a spec extension to normal import', () => {
    expect(
      chartSnapshot(JSON.stringify({ ...spec, data, spec: { extension: true } })),
    ).toBeUndefined();
  });

  it('leaves a top-level table with a spec extension to normal import', () => {
    expect(
      chartSnapshot(JSON.stringify({ type: 'table', columns: [{ key: 'state' }], data, spec: {} })),
    ).toBeUndefined();
  });

  it('refuses a tagged chart result missing its rows', () => {
    expect(() => chartSnapshot(chartResult({ data: undefined }))).toThrow(
      new ProjectFormatError('This OpenData chart result has no rows to import.'),
    );
  });

  it('leaves a document with only a spec extension to normal import', () => {
    expect(chartSnapshot(JSON.stringify({ spec: { extension: true } }))).toBeUndefined();
  });

  it('returns undefined for a saved Studio project', () => {
    const project = parseProject(JSON.stringify({ ...spec, data }));
    expect(chartSnapshot(serializeProject(project))).toBeUndefined();
  });

  it('returns undefined for JSON that is not a chart result', () => {
    expect(chartSnapshot('{"question":"median income"}')).toBeUndefined();
  });

  it('returns undefined for malformed JSON rather than throwing', () => {
    expect(chartSnapshot('{ not json')).toBeUndefined();
  });

  it('returns undefined for delimited text', () => {
    expect(chartSnapshot('state,year\nMaryland,2019')).toBeUndefined();
  });
});

describe('refusing a chart result that cannot be used', () => {
  it('refuses a result with no rows', () => {
    expect(() => chartSnapshot(chartResult({ data: [], rowCount: 0 }))).toThrow(
      new ProjectFormatError('This OpenData chart result has no rows to import.'),
    );
  });

  it('refuses a cell that is not a scalar, naming the column', () => {
    const rows = [{ state: 'Maryland', year: 2019, median_income: { amount: 86738 } }];
    expect(() => chartSnapshot(chartResult({ data: rows, rowCount: 1 }))).toThrow(
      new ProjectFormatError(
        'The “median_income” column has a value that is not text, a number, true, false or null.',
      ),
    );
  });

  it('refuses a cell whose number overflows to infinity', () => {
    // JSON.parse turns a number past the double range into Infinity, which must not reach a spec.
    const result = `{"_view":"chart","spec":${JSON.stringify(spec)},"data":[{"state":"Utah","year":2021,"median_income":1e400}],"rowCount":1}`;
    expect(() => chartSnapshot(result)).toThrow(
      new ProjectFormatError('The “median_income” column has a number that is not finite.'),
    );
  });

  it('refuses nested spec data that disagrees with the result rows', () => {
    const conflicting = { ...spec, data: [{ state: 'Texas', year: 2000, median_income: 1 }] };
    expect(() => chartSnapshot(chartResult({ spec: conflicting }))).toThrow(
      new ProjectFormatError(
        'This chart result’s spec and data disagree. Re-export the result and try again.',
      ),
    );
  });

  it('refuses an unsafe source link through normal import', () => {
    const unsafe = {
      ...spec,
      chrome: { title: 'Median income', source: { text: 'Census', href: 'javascript:alert(1)' } },
    };
    expect(() => chartSnapshot(chartResult({ spec: unsafe }))).toThrow(ProjectFormatError);
  });

  it('refuses a result that declares it is truncated', () => {
    expect(() => chartSnapshot(chartResult({ truncated: true }))).toThrow(
      new ImportRefusedError(
        'This OpenData chart result is marked as truncated. Re-run the query without a row limit before importing.',
      ),
    );
  });

  it('refuses a declared row count that disagrees with the rows present', () => {
    expect(() => chartSnapshot(chartResult({ rowCount: 12 }))).toThrow(
      new ProjectFormatError('This chart result reports 12 rows but carries 4.'),
    );
  });

  it('refuses a result holding fewer rows than its query returned', () => {
    expect(() => chartSnapshot(chartResult({ originalRowCount: 50 }))).toThrow(
      new ImportRefusedError(
        'This chart result returned 50 rows but carries only 4. Re-run the query without a row limit.',
      ),
    );
  });

  it('refuses a result that passes the row limit', () => {
    const many = Array.from({ length: 20001 }, (_, index) => ({
      state: `S${index}`,
      year: 2020,
      median_income: index,
    }));
    expect(() => chartSnapshot(chartResult({ data: many, rowCount: many.length }))).toThrow(
      ImportRefusedError,
    );
  });
});

describe('the boundary between a pasted drawing and its private metadata', () => {
  it('counts the whole result against the plain JSON import limit', () => {
    expect(() => chartSnapshot(chartResult({ sql: 'x'.repeat(5_000_000) }))).toThrow(
      new ImportRefusedError('Choose a document smaller than 5 MB.'),
    );
  });

  it('refuses malformed completeness rather than silently treating it as unknown', () => {
    expect(() => chartSnapshot(chartResult({ truncated: 'true' }))).toThrow(
      new ProjectFormatError('The chart result’s truncated flag must be true or false.'),
    );
  });

  it('refuses a Studio project nested in the drawing slot', () => {
    const project = parseProject(JSON.stringify({ ...spec, data }));
    expect(() => chartSnapshot(chartResult({ spec: project }))).toThrow(
      new ProjectFormatError('Paste the Studio project on its own, outside the chart result.'),
    );
  });

  it.each([
    ['query', { sql: 'private query' }],
    ['extension', { metadata: { query: { sql: 'private query' } } }],
    ['saved origin', { dataOrigin: { sql: 'private query' } }],
    ['key', { apiKey: 'private key' }],
    ['credit token', { chrome: { source: { text: 'Census', token: 'private token' } } }],
    ['query parameters', { sql_params: ['private place'] }],
  ])('refuses a misplaced %s inside the drawing without quoting it', (_, extra) => {
    expect(() => chartSnapshot(chartResult({ spec: { ...spec, ...extra } }))).toThrow(
      new ProjectFormatError(
        'Remove query details and credentials from the drawing before importing.',
      ),
    );
  });

  it.each([
    'https://user:password@example.org',
    'https://example.org/?api_key=private',
    'mailto:user@example.org',
    'not a URL',
  ])('refuses a non-public source link %s', (href) => {
    const chrome = { source: { text: 'Census', href } };
    expect(() => chartSnapshot(chartResult({ spec: { ...spec, chrome } }))).toThrow(
      new ProjectFormatError('Use a public HTTP or HTTPS source link without credentials.'),
    );
  });
});

it('keeps data fields named like metadata when the nested rows agree', () => {
  const rows = data.map((row) => ({ ...row, token: 'A' }));
  const drawing = { ...spec, data: rows, fields: { token: { type: 'text' } } };
  expect(chartSnapshot(chartResult({ spec: drawing, data: rows }))?.project.source).toEqual(rows);
});
