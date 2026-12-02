/**
 * Runs the four find-data host tools against a real OpenData client whose `fetch` is faked, since
 * OpenData is a service the app doesn't own. Every case calls `run` the way the reply loop does
 * and asserts the whole outcome the model would see.
 */

import type { HostTool, HostToolOutcome } from '@openstudio/assistant/loop';
import { FIND_DATA_TOOLS } from '@openstudio/core/assistant/find-data';
import { describe, expect, it } from 'vitest';
import {
  createOpenDataClient,
  type DatasetSummary,
  OpenDataError,
  type QueryResult,
} from './client';
import { openDataTools, type ProposedData } from './tools';

const BASE = 'https://api.example.test';
const KEY = `od_live_${'a'.repeat(32)}`;
const TRUNCATED_MARKER = '…(truncated)';

interface Sent {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A fetch that records each request and answers with `respond`; a signal already aborted throws its reason. */
function fakeFetch(respond: (sent: Sent) => Response) {
  const sent: Sent[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    sent.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers: { ...(init?.headers as Record<string, string>) },
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    init?.signal?.throwIfAborted();
    return respond(sent[sent.length - 1] as Sent);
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

/** The tools over a fake OpenData answering with `respond`, plus what the hooks heard. */
function setup(respond: (sent: Sent) => Response) {
  const { fetch, sent } = fakeFetch(respond);
  const steps: { sentence: string; sql?: string }[] = [];
  const proposals: ProposedData[] = [];
  const tools = openDataTools(createOpenDataClient({ baseUrl: BASE, fetch }), KEY, {
    onStep: (sentence, sql) => steps.push({ sentence, ...(sql === undefined ? {} : { sql }) }),
    onProposal: (proposed) => proposals.push(proposed),
  });
  return { tools, sent, steps, proposals };
}

function toolNamed(tools: HostTool[], name: string): HostTool {
  const tool = tools.find((candidate) => candidate.definition.name === name);
  if (!tool) throw new Error(`No tool named ${name}.`);
  return tool;
}

const live = new AbortController().signal;

function contentOf(outcome: HostToolOutcome): string {
  if (!outcome.ok) throw new Error(`Expected a success, got: ${outcome.message}`);
  return outcome.content;
}

const SQL = 'SELECT state, avg(fmr_2br) AS rent FROM hud/fair-market-rents GROUP BY 1';
const PROPOSAL = {
  sql: SQL,
  params: [2024],
  title: 'Two-bedroom rent by state',
  description: 'Average two-bedroom rent in each state.',
  dataset: 'hud/fair-market-rents',
};
const PREVIEW = { sql: SQL, params: [2024], description: 'Looks at rent in each state.' };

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

function queryBody(overrides: Record<string, unknown> = {}) {
  return {
    columns: ['state', 'rent'],
    types: ['VARCHAR', 'DOUBLE'],
    rows: [
      ['Alabama', 812.5],
      ['Alaska', 1340],
    ],
    row_count: 2,
    truncated: false,
    warnings: [],
    ...overrides,
  };
}

describe('definitions', () => {
  it('offers the four find-data descriptors in the order the model sees them', () => {
    const { tools } = setup(() => json({}));

    expect(tools.map((tool) => tool.definition)).toEqual([...FIND_DATA_TOOLS]);
    expect(tools.map((tool) => tool.definition.name)).toEqual([
      'find_datasets',
      'describe_dataset',
      'preview_query',
      'propose_data',
    ]);
  });
});

describe('find_datasets', () => {
  const RENT = {
    provider: 'hud',
    slug: 'fair-market-rents',
    name: 'Fair Market Rents by County',
    description: 'Columns for area name, county and 2-bedroom FMR.',
    description_layman: 'What it costs to rent a 2-bedroom apartment in your county.',
    rows: 203795,
    temporal_granularity: 'annual',
    geographic_scope: 'county',
    known_limitations: ['Only covers 2-bedroom units.'],
    columns: [
      {
        name: 'state',
        type: 'integer',
        description: '2-digit state FIPS code',
        sample_values: [1, 2, 4, 5, 6, 8, 9],
      },
      { name: 'fmr_2br', type: 'integer', description: 'Rent in dollars', sample_values: [194] },
    ],
    available_views: [{ name: 'latest' }, { name: 'all' }],
  };
  const INCOME = {
    provider: 'census',
    slug: 'income',
    name: 'Household Income',
    description: 'Median household income by state.',
    rows: 52,
    temporal_granularity: 'annual',
    geographic_scope: 'state',
    known_limitations: [],
    columns: [
      { name: 'state', type: 'varchar', description: 'State name', sample_values: ['Alabama'] },
    ],
    available_views: [],
  };

  it('searches with the key, announces the search and lists each dataset for the model', async () => {
    const { tools, sent, steps } = setup(() =>
      json({
        datasets: [RENT, INCOME],
        join_hints: [
          {
            datasets: ['hud/fair-market-rents', 'census/income'],
            join_key: 'state',
            join_sql: 'SELECT 1',
          },
        ],
      }),
    );

    const outcome = await toolNamed(tools, 'find_datasets').run(
      { queries: ['  rent by state ', 'household income'] },
      live,
    );

    expect(sent).toEqual([
      {
        url: `${BASE}/v1/discover/batch`,
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${KEY}`,
          'Content-Type': 'application/json',
        },
        body: { queries: ['rent by state', 'household income'], limit_per_query: 5 },
      },
    ]);
    expect(steps).toEqual([
      { sentence: 'Searching OpenData for “rent by state, household income”' },
    ]);
    expect(JSON.parse(contentOf(outcome))).toEqual({
      datasets: [
        {
          ref: 'hud/fair-market-rents',
          name: 'Fair Market Rents by County',
          description: 'What it costs to rent a 2-bedroom apartment in your county.',
          rows: 203795,
          limitations: ['Only covers 2-bedroom units.'],
          granularity: 'annual',
          geography: 'county',
          columns: [
            {
              name: 'state',
              type: 'integer',
              description: '2-digit state FIPS code',
              sample_values: [1, 2, 4, 5, 6],
            },
            {
              name: 'fmr_2br',
              type: 'integer',
              description: 'Rent in dollars',
              sample_values: [194],
            },
          ],
          views: ['latest', 'all'],
        },
        {
          ref: 'census/income',
          name: 'Household Income',
          description: 'Median household income by state.',
          rows: 52,
          limitations: [],
          granularity: 'annual',
          geography: 'state',
          columns: [
            {
              name: 'state',
              type: 'varchar',
              description: 'State name',
              sample_values: ['Alabama'],
            },
          ],
          views: [],
        },
      ],
      join_hints: [
        {
          datasets: ['hud/fair-market-rents', 'census/income'],
          join_key: 'state',
          join_sql: 'SELECT 1',
        },
      ],
    });
  });
});

describe('describe_dataset', () => {
  it('returns the dataset metadata as JSON when it fits the cap', async () => {
    const meta = { name: 'Fair Market Rents', columns: [{ name: 'state' }] };
    const { tools, sent, steps } = setup(() => json(meta));

    const outcome = await toolNamed(tools, 'describe_dataset').run(
      { dataset: 'hud/fair-market-rents' },
      live,
    );

    expect(sent.map(({ url, method }) => ({ url, method }))).toEqual([
      { url: `${BASE}/v1/datasets/hud/fair-market-rents/meta`, method: 'GET' },
    ]);
    expect(JSON.parse(contentOf(outcome))).toEqual(meta);
    expect(steps).toEqual([{ sentence: 'Reading the dataset details' }]);
  });

  it('cuts metadata longer than 8,000 characters and marks the cut', async () => {
    const { tools } = setup(() => json({ name: 'Huge', methodology: 'x'.repeat(20_000) }));

    const content = contentOf(
      await toolNamed(tools, 'describe_dataset').run({ dataset: 'hud/fair-market-rents' }, live),
    );

    expect(content.endsWith(TRUNCATED_MARKER)).toBe(true);
    expect(content.length).toBe(8_000 + TRUNCATED_MARKER.length);
    expect(content.startsWith('{"name":"Huge"')).toBe(true);
  });
});

describe('preview_query', () => {
  it('runs the query for 50 rows, announces its description and returns the result to the model', async () => {
    const { tools, sent, steps } = setup(() =>
      json(queryBody({ truncated: true, warnings: ['Result truncated'] })),
    );

    const outcome = await toolNamed(tools, 'preview_query').run(
      { ...PREVIEW, sql: `  ${SQL}  ` },
      live,
    );

    expect(sent.map(({ url, body }) => ({ url, body }))).toEqual([
      {
        url: `${BASE}/v1/query`,
        body: { sql: SQL, params: [2024], row_limit: 50, response_format: 'columnar' },
      },
    ]);
    expect(steps).toEqual([{ sentence: 'Looks at rent in each state.', sql: SQL }]);
    expect(JSON.parse(contentOf(outcome))).toEqual({
      columns: ['state', 'rent'],
      types: ['VARCHAR', 'DOUBLE'],
      rows: [
        ['Alabama', 812.5],
        ['Alaska', 1340],
      ],
      truncated: true,
      warnings: ['Result truncated'],
    });
  });

  it('hands OpenData’s reason for bad SQL back to the model as a failure it can fix', async () => {
    const { tools } = setup(() =>
      json({ detail: 'Binder Error: column "rent" not found' }, { status: 400 }),
    );

    expect(await toolNamed(tools, 'preview_query').run(PREVIEW, live)).toEqual({
      ok: false,
      message: 'Binder Error: column "rent" not found',
    });
  });
});

describe('propose_data', () => {
  it('fetches up to 10,000 rows, hands the author the full result and tells the model only the size', async () => {
    const { tools, sent, steps, proposals } = setup(() => json(queryBody()));

    const outcome = await toolNamed(tools, 'propose_data').run(
      { ...PROPOSAL, sql: `  ${SQL}  ` },
      live,
    );

    expect(sent.map(({ body }) => body)).toEqual([
      { sql: SQL, params: [2024], row_limit: 10_000, response_format: 'columnar' },
    ]);
    expect(steps).toEqual([{ sentence: 'Average two-bedroom rent in each state.', sql: SQL }]);
    expect(proposals).toEqual([
      {
        proposal: PROPOSAL,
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
    const { tools, proposals } = setup(({ url }) =>
      url.endsWith('/v1/discover/batch')
        ? json({ datasets: [RENT_JSON], join_hints: [] })
        : json(queryBody()),
    );

    await toolNamed(tools, 'find_datasets').run({ queries: ['rent'] }, live);
    await toolNamed(tools, 'propose_data').run(PROPOSAL, live);

    expect(proposals.map((proposed) => proposed.dataset)).toEqual([RENT_SUMMARY]);
  });

  it('names the proposal’s dataset from the summaries the tools started with', async () => {
    const { fetch } = fakeFetch(() => json(queryBody()));
    const proposals: ProposedData[] = [];
    const tools = openDataTools(
      createOpenDataClient({ baseUrl: BASE, fetch }),
      KEY,
      { onProposal: (proposed) => proposals.push(proposed) },
      { known: [RENT_SUMMARY] },
    );

    await toolNamed(tools, 'propose_data').run(PROPOSAL, live);

    expect(proposals.map((proposed) => proposed.dataset)).toEqual([RENT_SUMMARY]);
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
      json(queryBody({ columns: ['rent', 'rent'], types: ['DOUBLE', 'DOUBLE'], rows: [[1, 2]] })),
    );

    expect(await toolNamed(tools, 'propose_data').run(PROPOSAL, live)).toEqual({
      ok: false,
      message: 'Give every column a unique, nonempty heading.',
    });
    expect(proposals).toEqual([]);
  });
});

describe('failures', () => {
  it('names the field when the model’s input is invalid and never calls OpenData', async () => {
    const { tools, sent } = setup(() => json({}));

    expect(await toolNamed(tools, 'find_datasets').run({ queries: [] }, live)).toEqual({
      ok: false,
      message: '“queries” must be a list of 1 to 5 search phrases.',
    });
    expect(sent).toEqual([]);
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
  ])('ends the reply on $name, carrying the OpenData error as the cause', async ({
    tool,
    input,
    response,
    message,
    kind,
  }) => {
    const { tools } = setup(response);

    const outcome = await toolNamed(tools, tool).run(input, live);

    expect(outcome).toEqual({ ok: false, message, end: true, cause: expect.any(OpenDataError) });
    expect(((outcome as { cause: OpenDataError }).cause as OpenDataError).kind).toBe(kind);
  });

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
