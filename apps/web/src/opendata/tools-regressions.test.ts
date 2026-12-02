/**
 * Regressions for the find-data host tools and the result importer that the contract tests leave
 * open: OpenData failures the model can work around, the metadata cap's edge, rows the importer
 * refuses, and value types beyond numbers and text. OpenData's network is faked; the client and
 * importer are real.
 */

import type { HostTool } from '@openstudio/assistant/loop';
import { ImportRefusedError } from '@openstudio/core/errors';
import { describe, expect, it } from 'vitest';
import { createOpenDataClient, type QueryResult } from './client';
import { importedFromResult } from './rows';
import { openDataTools, type ProposedData } from './tools';

const KEY = `od_live_${'b'.repeat(32)}`;
const live = new AbortController().signal;
const ROW_ID = expect.any(String);

const PROPOSAL = {
  sql: 'SELECT state, rent FROM hud/fair-market-rents',
  params: [],
  title: 'Rent by state',
  description: 'Rent in each state.',
  dataset: 'hud/fair-market-rents',
};
const PREVIEW = { sql: PROPOSAL.sql, params: [], description: 'Looks at rent.' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** The tools over a fake OpenData whose every request gets `respond()`, plus the proposals heard. */
function setup(respond: () => Promise<Response>) {
  const proposals: ProposedData[] = [];
  const client = createOpenDataClient({ baseUrl: 'https://api.example.test', fetch: respond });
  const tools = openDataTools(client, KEY, { onProposal: (proposed) => proposals.push(proposed) });
  return { tools, proposals };
}

function toolNamed(tools: HostTool[], name: string): HostTool {
  const tool = tools.find((candidate) => candidate.definition.name === name);
  if (!tool) throw new Error(`No tool named ${name}.`);
  return tool;
}

function result(columns: string[], types: string[], rows: unknown[][]): QueryResult {
  return { columns, types, rows, rowCount: rows.length, truncated: false, warnings: [] };
}

describe('tool failures the model can work around', () => {
  it.each([
    {
      name: 'an OpenData outage',
      respond: async () => json({ detail: 'boom' }, 503),
      message: 'OpenData had a problem answering. Try again.',
    },
    {
      name: 'an unreachable OpenData',
      respond: async (): Promise<Response> => {
        throw new TypeError('Failed to fetch');
      },
      message: 'Couldn’t reach OpenData.',
    },
  ])('hands $name back to the model without ending the reply', async ({ respond, message }) => {
    const { tools } = setup(respond);

    expect(await toolNamed(tools, 'preview_query').run(PREVIEW, live)).toEqual({
      ok: false,
      message,
    });
  });

  it('passes the importer’s ragged-row refusal to the model and proposes nothing', async () => {
    const { tools, proposals } = setup(async () =>
      json({
        columns: ['state', 'rent'],
        types: ['VARCHAR', 'DOUBLE'],
        rows: [
          ['Alabama', 812.5],
          ['Alaska', 1340, 'extra'],
        ],
        row_count: 2,
        truncated: false,
        warnings: [],
      }),
    );

    expect(await toolNamed(tools, 'propose_data').run(PROPOSAL, live)).toEqual({
      ok: false,
      message: 'Row 3 has 3 values and the header has 2 columns.',
    });
    expect(proposals).toEqual([]);
  });
});

describe('describe_dataset cap', () => {
  it('returns metadata of exactly 8,000 characters uncut', async () => {
    // `{"m":"…"}` adds 8 characters around the value.
    const meta = { m: 'x'.repeat(8_000 - 8) };
    const { tools } = setup(async () => json(meta));

    const outcome = await toolNamed(tools, 'describe_dataset').run(
      { dataset: 'hud/fair-market-rents' },
      live,
    );

    expect(outcome).toEqual({ ok: true, content: JSON.stringify(meta) });
  });
});

describe('importedFromResult value types', () => {
  it('reads booleans as TRUE/FALSE text, objects as JSON text and null timestamps as empty', () => {
    const imported = importedFromResult(
      result(
        ['state', 'urban', 'tags', 'logged_at'],
        ['VARCHAR', 'BOOLEAN', 'VARCHAR[]', 'TIMESTAMP WITH TIME ZONE'],
        [
          ['Alabama', true, ['south'], '2024-01-05T12:00:00Z'],
          ['Alaska', false, { region: 'west' }, null],
        ],
      ),
    );

    expect(imported.fields).toEqual({
      state: 'text',
      urban: 'text',
      tags: 'text',
      logged_at: 'date',
    });
    expect(imported.rows).toEqual([
      {
        _rowId: ROW_ID,
        state: 'Alabama',
        urban: 'TRUE',
        tags: '["south"]',
        logged_at: '2024-01-05T12:00:00.000Z',
      },
      {
        _rowId: ROW_ID,
        state: 'Alaska',
        urban: 'FALSE',
        tags: '{"region":"west"}',
        logged_at: null,
      },
    ]);
  });

  it('refuses a date column holding a value that is not a date', () => {
    expect(() =>
      importedFromResult(result(['day'], ['DATE'], [['2024-01-05'], ['someday']])),
    ).toThrow(
      new ImportRefusedError('Column “day” is a date column, but OpenData sent “someday”.'),
    );
  });
});
