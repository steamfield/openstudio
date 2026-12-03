import { describe, expect, it } from 'vitest';
import { createOpenDataClient, OpenDataError } from './client';

const BASE = 'https://api.example.test';

interface Sent {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A fetch that records each request and answers with `respond`. */
function fakeFetch(respond: (sent: Sent) => Response | Promise<Response>) {
  const sent: Sent[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request: Sent = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: { ...(init?.headers as Record<string, string>) },
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    sent.push(request);
    init?.signal?.throwIfAborted();
    return respond(request);
  };
  return { fetch, sent };
}

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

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

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the call to reject.');
}

describe('discover', () => {
  it('posts the queries to batch discover without a key and reads results, hints and the remaining count', async () => {
    const { fetch, sent } = fakeFetch(() =>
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
    const client = createOpenDataClient({ baseUrl: `${BASE}/`, fetch });

    const result = await client.discover(['median rent by state'], { limitPerQuery: 3 });

    expect(sent).toEqual([
      {
        url: `${BASE}/v1/discover/batch`,
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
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
    const { fetch } = fakeFetch(() =>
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
    const client = createOpenDataClient({ baseUrl: BASE, fetch });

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
    const { fetch, sent } = fakeFetch(() => json({ datasets: [] }));
    const client = createOpenDataClient({ baseUrl: BASE, fetch });

    const result = await client.discover(['gdp'], { key: 'od_live_abc' });

    expect(sent[0]?.headers.Authorization).toBe('Bearer od_live_abc');
    expect(sent[0]?.body).toEqual({ queries: ['gdp'], limit_per_query: 5 });
    expect(result).toEqual({ datasets: [], joinHints: [] });
  });

  it('reads the agency, the covered years and the last sync when OpenData sends them', async () => {
    const { fetch } = fakeFetch(() =>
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
    const client = createOpenDataClient({ baseUrl: BASE, fetch });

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

describe('failures', () => {
  const cases: [string, () => Response, Partial<OpenDataError>][] = [
    [
      'a 429 asking for sign-up',
      () =>
        json(
          {
            detail: 'Free searches are used up.',
            reason: 'signup_required',
            signup_url: 'https://tryopendata.ai/sign-up?from=x',
          },
          { status: 429, headers: { 'Retry-After': '1800' } },
        ),
      {
        kind: 'signupRequired',
        message: 'Free searches are used up.',
        status: 429,
        signupUrl: 'https://tryopendata.ai/sign-up?from=x',
        retryAfterSeconds: 1800,
      },
    ],
    [
      'a 429 asking for sign-up without a URL',
      () => json({ reason: 'signup_required' }, { status: 429 }),
      {
        kind: 'signupRequired',
        message: 'OpenData asks for a free account to keep searching.',
        status: 429,
        signupUrl: 'https://tryopendata.ai/sign-up',
      },
    ],
    [
      'another 429',
      () => json({ detail: 'Slow down.' }, { status: 429, headers: { 'Retry-After': '20' } }),
      { kind: 'rateLimit', message: 'Slow down.', status: 429, retryAfterSeconds: 20 },
    ],
    [
      'a 401',
      () => json({ detail: 'This API key has expired.' }, { status: 401 }),
      { kind: 'auth', message: 'This API key has expired.', status: 401 },
    ],
    [
      'a 403 without detail',
      () => new Response('', { status: 403 }),
      {
        kind: 'auth',
        message: 'OpenData didn’t accept the key. Connect OpenData again.',
        status: 403,
      },
    ],
    [
      'a 400 with a SQL error',
      () => json({ detail: 'Binder Error: column "rent" not found' }, { status: 400 }),
      { kind: 'refused', message: 'Binder Error: column "rent" not found', status: 400 },
    ],
    [
      'a 422 validation list',
      () =>
        json(
          { detail: [{ msg: 'row_limit too large' }, { msg: 'sql required' }] },
          { status: 422 },
        ),
      { kind: 'refused', message: 'row_limit too large sql required', status: 422 },
    ],
    [
      'a 400 with object SQL execution detail',
      () =>
        json(
          {
            detail: {
              message: '  Binder Error: column "rent" not found  ',
              code: 'SQL_EXECUTION_ERROR',
              hint: ' Check column names. ',
            },
          },
          { status: 400 },
        ),
      {
        kind: 'refused',
        message: 'Binder Error: column "rent" not found. Check column names.',
        status: 400,
      },
    ],
    [
      'a 400 with object SQL validation detail',
      () =>
        json(
          {
            detail: {
              message: ' SQL validation failed: ',
              code: 'SQL_VALIDATION_ERROR',
              errors: [' Function foo is not allowed. ', null, 12, '', '  ', 'No writes;'],
              hint: 'Only read-only SELECT queries with allowed functions are supported. See /docs/sql-query',
            },
          },
          { status: 400 },
        ),
      {
        kind: 'refused',
        message:
          'SQL validation failed. Function foo is not allowed. No writes. Only read-only SELECT queries with allowed functions are supported. See /docs/sql-query.',
        status: 400,
      },
    ],
    [
      'a 400 with object parameter count detail',
      () =>
        json(
          {
            detail: {
              message: 'Parameter count mismatch: expected 1, got 0.',
              code: 'PARAM_COUNT_MISMATCH',
              hint: 'Each ? in the SQL requires exactly one parameter in the params array.',
            },
          },
          { status: 400 },
        ),
      {
        kind: 'refused',
        message:
          'Parameter count mismatch: expected 1, got 0. Each ? in the SQL requires exactly one parameter in the params array.',
        status: 400,
      },
    ],
    [
      'a 401 with object detail',
      () =>
        json(
          { detail: { message: ' This API key has expired. ', hint: 'Connect OpenData again' } },
          { status: 401 },
        ),
      {
        kind: 'auth',
        message: 'This API key has expired. Connect OpenData again.',
        status: 401,
      },
    ],
    [
      'a 429 with object detail and only a hint',
      () =>
        json(
          { detail: { message: null, errors: 'not a list', hint: ' Try later! ' } },
          { status: 429 },
        ),
      { kind: 'rateLimit', message: 'Try later!', status: 429 },
    ],
    [
      'a signup 429 with object detail and only errors',
      () =>
        json(
          {
            detail: { errors: [' Free searches used? ', false], hint: {} },
            reason: 'signup_required',
          },
          { status: 429 },
        ),
      {
        kind: 'signupRequired',
        message: 'Free searches used?',
        status: 429,
        signupUrl: 'https://tryopendata.ai/sign-up',
      },
    ],
    [
      'a 400 with object detail but no usable strings',
      () =>
        json(
          {
            detail: {
              message: 42,
              errors: [null, false, {}, '', '  '],
              hint: ' ',
              code: 'SQL_EXECUTION_ERROR',
            },
          },
          { status: 400 },
        ),
      { kind: 'refused', message: 'OpenData refused the request.', status: 400 },
    ],
    [
      'a 500 with a stack detail',
      () => json({ detail: 'Traceback ...' }, { status: 500 }),
      { kind: 'unavailable', message: 'OpenData had a problem answering. Try again.', status: 500 },
    ],
    [
      'a 200 that is not JSON',
      () => new Response('<html>', { status: 200 }),
      { kind: 'unavailable', message: 'OpenData had a problem answering. Try again.', status: 200 },
    ],
  ];

  for (const [name, respond, expected] of cases) {
    it(`turns ${name} into a typed error`, async () => {
      const { fetch } = fakeFetch(respond);
      const client = createOpenDataClient({ baseUrl: BASE, fetch });

      const error = await rejection(client.discover(['x'], {}));

      expect(error).toBeInstanceOf(OpenDataError);
      expect({ ...(error as OpenDataError), message: (error as Error).message }).toEqual({
        name: 'OpenDataError',
        ...expected,
      });
    });
  }

  it.each([
    'javascript:alert(1)',
    '/sign-up',
    'not a URL',
  ])('uses the sign-up page instead of an unsafe URL: %s', async (signup_url) => {
    const { fetch } = fakeFetch(() =>
      json({ reason: 'signup_required', signup_url }, { status: 429 }),
    );
    const client = createOpenDataClient({ baseUrl: BASE, fetch });

    const error = await rejection(client.discover(['x'], {}));

    expect(error).toBeInstanceOf(OpenDataError);
    expect({ ...(error as OpenDataError), message: (error as Error).message }).toEqual({
      name: 'OpenDataError',
      kind: 'signupRequired',
      status: 429,
      message: 'OpenData asks for a free account to keep searching.',
      signupUrl: 'https://tryopendata.ai/sign-up',
    });
  });

  it('reports a broken response body as unreachable, keeping the cause', async () => {
    const cause = new TypeError('Connection closed while reading the body');
    const { fetch } = fakeFetch(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(cause);
            },
          }),
        ),
    );
    const client = createOpenDataClient({ baseUrl: BASE, fetch });

    const error = await rejection(
      client.query('SELECT 1', [], { key: 'od_live_abc', rowLimit: 50 }),
    );

    expect(error).toBeInstanceOf(OpenDataError);
    expect({ ...(error as OpenDataError), message: (error as Error).message }).toEqual({
      name: 'OpenDataError',
      kind: 'network',
      message: 'Couldn’t reach OpenData.',
    });
    expect((error as Error).cause).toBe(cause);
  });

  it('preserves aborts that happen while reading a response body', async () => {
    const controller = new AbortController();
    const reason = new DOMException('Stopped while reading', 'AbortError');
    const { fetch } = fakeFetch(
      () =>
        new Response(
          new ReadableStream({
            start(stream) {
              controller.abort(reason);
              stream.error(reason);
            },
          }),
        ),
    );
    const client = createOpenDataClient({ baseUrl: BASE, fetch });

    await expect(
      client.query('SELECT 1', [], {
        key: 'od_live_abc',
        rowLimit: 50,
        signal: controller.signal,
      }),
    ).rejects.toBe(reason);
  });

  it('reports a rejected fetch as unreachable, keeping the cause', async () => {
    const cause = new TypeError('Failed to fetch');
    const client = createOpenDataClient({
      baseUrl: BASE,
      fetch: async () => {
        throw cause;
      },
    });

    const error = await rejection(client.discover(['x'], {}));

    expect(error).toBeInstanceOf(OpenDataError);
    expect((error as OpenDataError).kind).toBe('network');
    expect((error as Error).message).toBe('Couldn’t reach OpenData.');
    expect((error as Error).cause).toBe(cause);
  });

  it('rethrows an abort untouched', async () => {
    const controller = new AbortController();
    const reason = new DOMException('Stopped', 'AbortError');
    controller.abort(reason);
    const { fetch } = fakeFetch(() => json({ datasets: [] }));
    const client = createOpenDataClient({ baseUrl: BASE, fetch });

    expect(await rejection(client.discover(['x'], { signal: controller.signal }))).toBe(reason);
  });
});

describe('query and metadata', () => {
  it('posts a columnar cross-dataset query with the row limit and reads the result', async () => {
    const { fetch, sent } = fakeFetch(() =>
      json({
        columns: ['state', 'rent'],
        types: ['VARCHAR', 'DOUBLE'],
        rows: [['Alabama', 812.5], ['Alaska', 1340], 'not a row'],
        row_count: 2,
        execution_time_ms: 12,
        truncated: true,
        warnings: ['Result truncated'],
      }),
    );
    const client = createOpenDataClient({ baseUrl: BASE, fetch });

    const result = await client.query(
      'SELECT state, avg(fmr_2br) AS rent FROM hud/fair-market-rents WHERE year = ? GROUP BY 1',
      [2024],
      {
        key: 'od_live_abc',
        rowLimit: 50,
      },
    );

    expect(sent).toEqual([
      {
        url: `${BASE}/v1/query`,
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer od_live_abc',
          'Content-Type': 'application/json',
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

  it.each([
    '-1',
    '1.5',
    '1e999',
  ])('uses the returned rows when row_count is not a non-negative integer: %s', async (rowCount) => {
    const { fetch } = fakeFetch(
      () =>
        new Response(
          `{"columns":["value"],"types":["INT"],"rows":[[1],[2]],"row_count":${rowCount}}`,
        ),
    );
    const client = createOpenDataClient({ baseUrl: BASE, fetch });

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
      truncated: false,
      warnings: [],
    });
  });

  it('reads a dataset’s metadata with the key', async () => {
    const meta = { name: 'Fair Market Rents', columns: [{ name: 'state' }] };
    const { fetch, sent } = fakeFetch(() => json(meta));
    const client = createOpenDataClient({ baseUrl: BASE, fetch });

    expect(await client.datasetMeta('hud/fair-market-rents', { key: 'od_live_abc' })).toEqual(meta);
    expect(sent).toEqual([
      {
        url: `${BASE}/v1/datasets/hud/fair-market-rents/meta`,
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: 'Bearer od_live_abc' },
        body: undefined,
      },
    ]);
  });
});
