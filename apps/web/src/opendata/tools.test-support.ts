/** Shared helpers for the find-data tool tests: the fake fetch, tool setup, the sample SQL, proposal and imported rent fixtures. */

import type { HostTool } from '@openstudio/assistant/loop';
import { createOpenDataClient } from './client';
import { openDataTools, type ProposedData } from './tools';

export const BASE = 'https://api.example.test';

export const KEY = `od_live_${'a'.repeat(32)}`;

export interface Sent {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A fetch that records each request and answers with `respond`; a signal already aborted throws its reason. */
export function fakeFetch(respond: (sent: Sent) => Response) {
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

export function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

/** The tools over a fake OpenData answering with `respond`, plus what the hooks heard. */
export function setup(respond: (sent: Sent) => Response) {
  const { fetch, sent } = fakeFetch(respond);
  const steps: { sentence: string; sql?: string }[] = [];
  const proposals: ProposedData[] = [];
  const tools = openDataTools(createOpenDataClient({ baseUrl: BASE, fetch }), KEY, {
    onStep: (sentence, sql) => steps.push({ sentence, ...(sql === undefined ? {} : { sql }) }),
    onProposal: (proposed) => proposals.push(proposed),
  });
  return { tools, sent, steps, proposals };
}

export function toolNamed(tools: HostTool[], name: string): HostTool {
  const tool = tools.find((candidate) => candidate.definition.name === name);
  if (!tool) throw new Error(`No tool named ${name}.`);
  return tool;
}

export const live = new AbortController().signal;

export const SQL = 'SELECT state, avg(fmr_2br) AS rent FROM hud/fair-market-rents GROUP BY 1';

export const PREVIEW = { sql: SQL, params: [2024], description: 'Looks at rent in each state.' };

export function queryBody(overrides: Record<string, unknown> = {}) {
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
