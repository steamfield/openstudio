/** Tests the propose_data tool and the failures the find-data tools report to the model. */

import { describe, expect, it } from 'vitest';
import {
  createOpenDataClient,
  type DatasetSummary,
  OpenDataError,
  type QueryResult,
} from './client';
import { answerOpenData } from './client.test-support';
import { openDataTools, type ProposedData } from './tools';
import {
  BASE,
  json,
  KEY,
  live,
  PREVIEW,
  queryBody,
  SQL,
  setup,
  toolNamed,
} from './tools.test-support';

const PROPOSAL = {
  sql: SQL,
  params: [2024],
  title: 'Two-bedroom rent by state',
  description: 'Average two-bedroom rent in each state.',
  dataset: 'hud/fair-market-rents',
};

/** What the importer makes of `queryBody()`'s rows. */
const IMPORTED_RENTS = {
  key: '_rowId',
  rows: [
    { _rowId: expect.any(String), state: 'Alabama', rent: 812.5 },
    { _rowId: expect.any(String), state: 'Alaska', rent: 1340 },
  ],
  fields: { state: 'text', rent: 'number' },
  columns: {
    state: { format: { type: 'text' }, importedAs: 'state' },
    rent: { format: { type: 'number', number: expect.anything() }, importedAs: 'rent' },
  },
};

/** The client's summary of `hud/fair-market-rents` as OpenData's search describes it. */
const RENT_JSON = {
  provider: 'hud',
  slug: 'fair-market-rents',
  name: 'Fair Market Rents by County',
  rows: 203795,
  known_limitations: ['Only covers 2-bedroom units.'],
};

const RENT_SUMMARY: DatasetSummary = {
  ref: 'hud/fair-market-rents',
  provider: 'hud',
  slug: 'fair-market-rents',
  name: 'Fair Market Rents by County',
  rows: 203795,
  limitations: ['Only covers 2-bedroom units.'],
  columns: [],
  views: [],
  pageUrl: 'https://tryopendata.ai/datasets/hud/fair-market-rents',
};

describe('propose_data', () => {
  it('fetches up to 10,000 rows, hands the author the full result and tells the model only the size', async () => {
    const { tools, log, steps, proposals } = setup(() => json(queryBody()));

    const outcome = await toolNamed(tools, 'propose_data').run(
      { ...PROPOSAL, sql: `  ${SQL}  ` },
      live,
    );

    expect((await log.sent()).map(({ body }) => body)).toEqual([
      { sql: SQL, params: [2024], row_limit: 10_000, response_format: 'columnar' },
    ]);
    expect(steps).toEqual([{ sentence: 'Average two-bedroom rent in each state.', sql: SQL }]);
    expect(proposals).toEqual([
      {
        proposal: PROPOSAL,
        retrievedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        result: {
          columns: ['state', 'rent'],
          types: ['VARCHAR', 'DOUBLE'],
          rows: [
            ['Alabama', 812.5],
            ['Alaska', 1340],
          ],
          rowCount: 2,
          truncated: false,
          warnings: [],
        } satisfies QueryResult,
        imported: IMPORTED_RENTS,
      },
    ]);
    expect(outcome).toEqual({
      ok: true,
      content:
        'Shown to the author as a data plan with 2 rows and 2 columns. Reply with one short sentence.',
    });
  });

  it('names the proposal’s dataset as an earlier find_datasets call described it', async () => {
    const { tools, proposals } = setup((request) =>
      request.url.endsWith('/v1/discover/batch')
        ? json({ datasets: [RENT_JSON], join_hints: [] })
        : json(queryBody()),
    );

    await toolNamed(tools, 'find_datasets').run({ queries: ['rent'] }, live);
    await toolNamed(tools, 'propose_data').run(PROPOSAL, live);

    expect(proposals.map((proposed) => proposed.dataset)).toEqual([RENT_SUMMARY]);
  });

  it('names the proposal’s dataset from the summaries the tools started with', async () => {
    answerOpenData(() => json(queryBody()));
    const proposals: ProposedData[] = [];
    const tools = openDataTools(
      createOpenDataClient({ baseUrl: BASE }),
      KEY,
      { onProposal: (proposed) => proposals.push(proposed) },
      { known: [RENT_SUMMARY] },
    );

    await toolNamed(tools, 'propose_data').run(PROPOSAL, live);

    expect(proposals.map((proposed) => proposed.dataset)).toEqual([RENT_SUMMARY]);
  });

  it.each([
    ['a non-row', { rows: [['Iowa', 500], 'invalid'] }],
    ['a shifted type', { types: [null, 'DATE'] }],
    ['an invalid heading', { columns: [null, 'rent'] }],
    ['an inconsistent count', { row_count: 3 }],
    ['a malformed truncation flag', { truncated: 'true' }],
    [
      'a nested value',
      {
        rows: [
          ['Iowa', 500],
          ['Ohio', { amount: 100 }],
        ],
      },
    ],
  ] as const)('refuses %s before offering data for approval', async (_, change) => {
    const { tools, proposals } = setup(() => json(queryBody(change)));
    expect(await toolNamed(tools, 'propose_data').run(PROPOSAL, live)).toEqual({
      ok: false,
      message: 'OpenData returned inconsistent rows. Check the columns and run the query again.',
    });
    expect(proposals).toEqual([]);
  });

  it('refuses a result cut at the row limit and proposes nothing', async () => {
    const { tools, proposals } = setup(() => json(queryBody({ truncated: true })));

    expect(await toolNamed(tools, 'propose_data').run(PROPOSAL, live)).toEqual({
      ok: false,
      message:
        'This query returns more than 10,000 rows. Aggregate it further (fewer categories, a coarser time grain) and propose again.',
    });
    expect(proposals).toEqual([]);
  });

  it('refuses a result with no rows and proposes nothing', async () => {
    const { tools, proposals } = setup(() => json(queryBody({ rows: [], row_count: 0 })));

    expect(await toolNamed(tools, 'propose_data').run(PROPOSAL, live)).toEqual({
      ok: false,
      message: 'This query returns no rows. Check the filters against the data and propose again.',
    });
    expect(proposals).toEqual([]);
  });

  it('passes the importer’s refusal to the model and proposes nothing', async () => {
    const { tools, proposals } = setup(() =>
      json(
        queryBody({
          columns: ['rent', 'rent'],
          types: ['DOUBLE', 'DOUBLE'],
          rows: [[1, 2]],
          row_count: 1,
        }),
      ),
    );

    expect(await toolNamed(tools, 'propose_data').run(PROPOSAL, live)).toEqual({
      ok: false,
      message: 'Row 1 is the header. Columns 1 and 2 are both called rent.',
    });
    expect(proposals).toEqual([]);
  });
});

describe('failures', () => {
  it('names the field when the model’s input is invalid and never calls OpenData', async () => {
    const { tools, log } = setup(() => json({}));

    expect(await toolNamed(tools, 'find_datasets').run({ queries: [] }, live)).toEqual({
      ok: false,
      message: '“queries” must be a list of 1 to 5 search phrases.',
    });
    expect(await log.sent()).toEqual([]);
  });

  it.each([
    {
      name: 'a rejected key',
      tool: 'preview_query',
      input: PREVIEW,
      response: () => json({ detail: 'This API key has expired.' }, { status: 401 }),
      message: 'This API key has expired.',
      kind: 'auth',
    },
    {
      name: 'a used-up free search allowance',
      tool: 'find_datasets',
      input: { queries: ['rent'] },
      response: () =>
        json({ detail: 'Free searches are used up.', reason: 'signup_required' }, { status: 429 }),
      message: 'Free searches are used up.',
      kind: 'signupRequired',
    },
  ])(
    'ends the reply on $name, carrying the OpenData error as the cause',
    async ({ tool, input, response, message, kind }) => {
      const { tools } = setup(response);

      const outcome = await toolNamed(tools, tool).run(input, live);

      expect(outcome).toEqual({ ok: false, message, end: true, cause: expect.any(OpenDataError) });
      expect(((outcome as { cause: OpenDataError }).cause as OpenDataError).kind).toBe(kind);
    },
  );

  it('lets the model carry on after a rate limit', async () => {
    const { tools } = setup(() => json({ detail: 'Slow down.' }, { status: 429 }));

    expect(await toolNamed(tools, 'preview_query').run(PREVIEW, live)).toEqual({
      ok: false,
      message: 'Slow down.',
    });
  });

  it('rejects with the abort reason when the reply is stopped', async () => {
    const controller = new AbortController();
    const reason = new DOMException('Stopped', 'AbortError');
    controller.abort(reason);
    const { tools } = setup(() => json(queryBody()));

    await expect(toolNamed(tools, 'preview_query').run(PREVIEW, controller.signal)).rejects.toBe(
      reason,
    );
  });
});

it('rejects a known million-row result without fetching a larger slice', async () => {
  const { tools, log, proposals } = setup(() =>
    json(queryBody({ truncated: true, row_count: 1_000_000 })),
  );
  const preview = await toolNamed(tools, 'preview_query').run(PREVIEW, live);
  const message =
    'This query returns more than 10,000 rows. Aggregate it further (fewer categories, a coarser time grain) and propose again.';
  expect(preview.ok && JSON.parse(preview.content)).toEqual({
    columns: ['state', 'rent'],
    types: ['VARCHAR', 'DOUBLE'],
    rows: [
      ['Alabama', 812.5],
      ['Alaska', 1340],
    ],
    truncated: true,
    warnings: [],
    reportedRows: 1_000_000,
    guidance: message,
  });
  expect(await toolNamed(tools, 'propose_data').run(PROPOSAL, live)).toEqual({
    ok: false,
    message,
  });
  expect((await log.sent()).map(({ body }) => body)).toEqual([
    { sql: SQL, params: [2024], row_limit: 50, response_format: 'columnar' },
  ]);
  expect(proposals).toEqual([]);
});

it.each([
  ['unknown completeness', undefined, 2024, SQL],
  ['possible truncation', true, 2024, SQL],
  ['different parameters', false, 2025, SQL],
  ['different SQL', false, 2024, `${SQL} ORDER BY state`],
] as const)(
  'refetches for %s and imports only the final result',
  async (_, truncated, year, sql) => {
    const { tools, log, proposals } = setup(async (request) =>
      json(
        (await request.json()).row_limit === 50
          ? queryBody({ truncated, rows: [['Old', 10]], row_count: 1 })
          : queryBody(),
      ),
    );
    await toolNamed(tools, 'preview_query').run(PREVIEW, live);
    await toolNamed(tools, 'propose_data').run({ ...PROPOSAL, sql, params: [year] }, live);
    expect((await log.sent()).map(({ body }) => body)).toEqual([
      { sql: SQL, params: [2024], row_limit: 50, response_format: 'columnar' },
      { sql, params: [year], row_limit: 10000, response_format: 'columnar' },
    ]);
    expect(proposals.map((plan) => plan.imported)).toEqual([IMPORTED_RENTS]);
  },
);

it('bounds wide previews at complete rows and keeps the full typed result for review', async () => {
  const rows = [
    ['Alabama', 812.5],
    ['a'.repeat(18000), 1340],
  ];
  const { tools, log, proposals } = setup(() => json(queryBody({ rows })));
  const preview = await toolNamed(tools, 'preview_query').run(PREVIEW, live);
  expect(preview.ok && JSON.parse(preview.content)).toEqual({
    columns: ['state', 'rent'],
    types: ['VARCHAR', 'DOUBLE'],
    rows: [['Alabama', 812.5]],
    truncated: true,
    warnings: [],
    reportedRows: 2,
  });
  await toolNamed(tools, 'propose_data').run(PROPOSAL, live);
  expect((await log.sent()).map(({ body }) => body)).toEqual([
    { sql: SQL, params: [2024], row_limit: 50, response_format: 'columnar' },
  ]);
  expect(proposals.map((plan) => plan.result.rows)).toEqual([rows]);
});
