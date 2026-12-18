/** Tests the find-data tool definitions and the find_datasets, describe_dataset and preview_query tools. */

import type { HostToolOutcome } from '@openstudio/assistant/loop';
import { FIND_DATA_TOOLS } from '@openstudio/core/assistant/find-data';
import { describe, expect, it } from 'vitest';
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

const TRUNCATED_MARKER = '…(truncated)';

function contentOf(outcome: HostToolOutcome): string {
  if (!outcome.ok) throw new Error(`Expected a success, got: ${outcome.message}`);
  return outcome.content;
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
    const { tools, log, steps } = setup(() =>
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

    expect(await log.sent()).toEqual([
      {
        url: `${BASE}/v1/discover/batch`,
        method: 'POST',
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${KEY}`,
          'content-type': 'application/json',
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
    const { tools, log, steps } = setup(() => json(meta));

    const outcome = await toolNamed(tools, 'describe_dataset').run(
      { dataset: 'hud/fair-market-rents' },
      live,
    );

    expect((await log.sent()).map(({ url, method }) => ({ url, method }))).toEqual([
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
  it('does not assure the model a preview is complete when no flag was returned', async () => {
    const { tools } = setup(() => json(queryBody({ truncated: undefined })));
    const outcome = await toolNamed(tools, 'preview_query').run(PREVIEW, live);
    expect(JSON.parse(contentOf(outcome))).toEqual({
      columns: ['state', 'rent'],
      types: ['VARCHAR', 'DOUBLE'],
      rows: [
        ['Alabama', 812.5],
        ['Alaska', 1340],
      ],
      warnings: [],
    });
  });

  it('runs the query for 50 rows, announces its description and returns the result to the model', async () => {
    const { tools, log, steps } = setup(() =>
      json(queryBody({ truncated: true, warnings: ['Result truncated'] })),
    );

    const outcome = await toolNamed(tools, 'preview_query').run(
      { ...PREVIEW, sql: `  ${SQL}  ` },
      live,
    );

    expect((await log.sent()).map(({ url, body }) => ({ url, body }))).toEqual([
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

it('asks for fewer columns when even the first row exceeds the preview budget', async () => {
  const { tools } = setup(() => json(queryBody({ rows: [['x'.repeat(17000), 3]], row_count: 1 })));
  expect(await toolNamed(tools, 'preview_query').run(PREVIEW, live)).toEqual({
    ok: false,
    message:
      'This preview is too wide. Select only the chart columns and omit long text or geometry.',
  });
});
