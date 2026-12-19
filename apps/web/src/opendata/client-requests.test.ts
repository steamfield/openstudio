/** Tests the OpenData client's requests and parsing: batch discover, dataset details, columnar queries and metadata. */

import { describe, expect, it } from 'vitest';
import { createOpenDataClient } from './client';
import { answerOpenData, BASE, json } from './client.test-support';

const RENT = {
  provider: 'hud',
  slug: 'fair-market-rents',
  name: 'Fair Market Rents by County (2-Bedroom)',
  description: 'Columns for area name, county, FIPS code and 2-bedroom FMR.',
  description_layman: 'What it costs to rent a decent 2-bedroom apartment in your county.',
  rows: 203795,
  temporal_granularity: 'annual',
  geographic_scope: 'county',
  known_limitations: ['Only covers 2-bedroom units.'],
  columns: [
    {
      name: 'state',
      type: 'integer',
      description: '2-digit state FIPS code',
      sample_values: [1, 21],
    },
    { name: 'fmr_2br', type: 'integer', sample_values: [194] },
  ],
  available_views: [{ name: 'latest', description: 'Latest year' }, { name: 'all' }],
  sample_rows: [{ state: 1, fmr_2br: 194 }],
};

describe('discover', () => {
  it('posts the queries to batch discover without a key and reads results, hints and the remaining count', async () => {
    const log = answerOpenData(() =>
      json(
        {
          query_results: [],
          datasets: [RENT],
          join_hints: [
            {
              datasets: ['hud/fair-market-rents', 'census/income'],
              join_key: 'state',
              compatibility: 'x',
              source: 'graph',
              join_sql: 'SELECT 1',
            },
            { datasets: [], compatibility: 'x', source: 'heuristic' },
          ],
          processing_time_ms: 4,
        },
        { headers: { 'X-RateLimit-Remaining': '7' } },
      ),
    );
    const client = createOpenDataClient({ baseUrl: `${BASE}/` });

    const result = await client.discover(['median rent by state'], { limitPerQuery: 3 });

    expect(await log.sent()).toEqual([
      {
        url: `${BASE}/v1/discover/batch`,
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: { queries: ['median rent by state'], limit_per_query: 3 },
      },
    ]);
    expect(result).toEqual({
      datasets: [
        {
          ref: 'hud/fair-market-rents',
          provider: 'hud',
          slug: 'fair-market-rents',
          name: 'Fair Market Rents by County (2-Bedroom)',
          description: 'Columns for area name, county, FIPS code and 2-bedroom FMR.',
          descriptionLayman: 'What it costs to rent a decent 2-bedroom apartment in your county.',
          rows: 203795,
          temporalGranularity: 'annual',
          geographicScope: 'county',
          limitations: ['Only covers 2-bedroom units.'],
          columns: [
            {
              name: 'state',
              type: 'integer',
              description: '2-digit state FIPS code',
              sampleValues: [1, 21],
            },
            { name: 'fmr_2br', type: 'integer', sampleValues: [194] },
          ],
          views: ['latest', 'all'],
          pageUrl: 'https://tryopendata.ai/datasets/hud/fair-market-rents',
        },
      ],
      joinHints: [
        {
          datasets: ['hud/fair-market-rents', 'census/income'],
          joinKey: 'state',
          joinSql: 'SELECT 1',
        },
      ],
      remaining: 7,
    });
  });

  it('skips dataset references that cannot be selected or linked safely', async () => {
    answerOpenData(() =>
      json({
        datasets: [
          { provider: '../fred', slug: 'gdp' },
          { provider: 'fred', slug: '../gdp' },
          { provider: 'Federal Reserve', slug: 'gdp' },
          { provider: 'fred', slug: 'gdp?other=1' },
          { provider: 'fred', slug: 'gdp' },
        ],
      }),
    );
    const client = createOpenDataClient({ baseUrl: BASE });

    expect(await client.discover(['gdp'], {})).toEqual({
      datasets: [
        {
          ref: 'fred/gdp',
          provider: 'fred',
          slug: 'gdp',
          name: 'fred/gdp',
          limitations: [],
          columns: [],
          views: [],
          pageUrl: 'https://tryopendata.ai/datasets/fred/gdp',
        },
      ],
      joinHints: [],
    });
  });

  it('sends the key as a bearer token and leaves remaining out when the header is absent', async () => {
    const log = answerOpenData(() => json({ datasets: [] }));
    const client = createOpenDataClient({ baseUrl: BASE });

    const result = await client.discover(['gdp'], { key: 'od_live_abc' });

    const [sent] = await log.sent();
    expect(sent?.headers.authorization).toBe('Bearer od_live_abc');
    expect(sent?.body).toEqual({ queries: ['gdp'], limit_per_query: 5 });
    expect(result).toEqual({ datasets: [], joinHints: [] });
  });

  it('reads the agency, the covered years and the last sync when OpenData sends them', async () => {
    answerOpenData(() =>
      json({
        datasets: [
          {
            provider: 'fred',
            slug: 'gdp',
            provider_name: 'Federal Reserve',
            temporal_coverage_start: '1947-01-01T00:00:00Z',
            temporal_coverage_end: '2026-07-01T00:00:00Z',
            last_synced_at: '2026-11-30T08:15:00Z',
          },
          {
            provider: 'bls',
            slug: 'one-year',
            temporal_coverage_start: '2024-01-01T00:00:00Z',
            temporal_coverage_end: '2024-12-01T00:00:00Z',
          },
          { provider: 'bls', slug: 'open-ended', temporal_coverage_start: '2001-01-01T00:00:00Z' },
          { slug: 'no-provider' },
        ],
      }),
    );
    const client = createOpenDataClient({ baseUrl: BASE });

    const { datasets } = await client.discover(['gdp'], {});

    const bare = { limitations: [], columns: [], views: [] };
    expect(datasets).toEqual([
      {
        ref: 'fred/gdp',
        provider: 'fred',
        slug: 'gdp',
        name: 'fred/gdp',
        agency: 'Federal Reserve',
        period: '1947–2026',
        periodYears: [1947, 2026],
        lastUpdated: '2026-11-30T08:15:00Z',
        ...bare,
        pageUrl: 'https://tryopendata.ai/datasets/fred/gdp',
      },
      {
        ref: 'bls/one-year',
        provider: 'bls',
        slug: 'one-year',
        name: 'bls/one-year',
        period: '2024',
        periodYears: [2024, 2024],
        ...bare,
        pageUrl: 'https://tryopendata.ai/datasets/bls/one-year',
      },
      {
        ref: 'bls/open-ended',
        provider: 'bls',
        slug: 'open-ended',
        name: 'bls/open-ended',
        ...bare,
        pageUrl: 'https://tryopendata.ai/datasets/bls/open-ended',
      },
    ]);
  });
});

describe('query and metadata', () => {
  it('posts a columnar cross-dataset query with the row limit and reads the result', async () => {
    const log = answerOpenData(() =>
      json({
        columns: ['state', 'rent'],
        types: ['VARCHAR', 'DOUBLE'],
        rows: [
          ['Alabama', 812.5],
          ['Alaska', 1340],
        ],
        row_count: 2,
        execution_time_ms: 12,
        truncated: true,
        warnings: ['Result truncated'],
      }),
    );
    const client = createOpenDataClient({ baseUrl: BASE });

    const result = await client.query(
      'SELECT state, avg(fmr_2br) AS rent FROM hud/fair-market-rents WHERE year = ? GROUP BY 1',
      [2024],
      {
        key: 'od_live_abc',
        rowLimit: 50,
      },
    );

    expect(await log.sent()).toEqual([
      {
        url: `${BASE}/v1/query`,
        method: 'POST',
        headers: {
          accept: 'application/json',
          authorization: 'Bearer od_live_abc',
          'content-type': 'application/json',
        },
        body: {
          sql: 'SELECT state, avg(fmr_2br) AS rent FROM hud/fair-market-rents WHERE year = ? GROUP BY 1',
          params: [2024],
          row_limit: 50,
          response_format: 'columnar',
        },
      },
    ]);
    expect(result).toEqual({
      columns: ['state', 'rent'],
      types: ['VARCHAR', 'DOUBLE'],
      rows: [
        ['Alabama', 812.5],
        ['Alaska', 1340],
      ],
      rowCount: 2,
      truncated: true,
      warnings: ['Result truncated'],
    });
  });

  it.each(['-1', '1.5', '1e999'])(
    'uses the returned rows when row_count is not a non-negative integer: %s',
    async (rowCount) => {
      answerOpenData(
        () =>
          new Response(
            `{"columns":["value"],"types":["INT"],"rows":[[1],[2]],"row_count":${rowCount}}`,
          ),
      );
      const client = createOpenDataClient({ baseUrl: BASE });

      expect(
        await client.query('SELECT value FROM fred/gdp', [], {
          key: 'od_live_abc',
          rowLimit: 50,
        }),
      ).toEqual({
        columns: ['value'],
        types: ['INT'],
        rows: [[1], [2]],
        rowCount: 2,
        truncated: undefined,
        warnings: [],
      });
    },
  );

  it('reads a dataset’s metadata with the key', async () => {
    const meta = { name: 'Fair Market Rents', columns: [{ name: 'state' }] };
    const log = answerOpenData(() => json(meta));
    const client = createOpenDataClient({ baseUrl: BASE });

    expect(await client.datasetMeta('hud/fair-market-rents', { key: 'od_live_abc' })).toEqual(meta);
    expect(await log.sent()).toEqual([
      {
        url: `${BASE}/v1/datasets/hud/fair-market-rents/meta`,
        method: 'GET',
        headers: { accept: 'application/json', authorization: 'Bearer od_live_abc' },
        body: undefined,
      },
    ]);
  });
});
