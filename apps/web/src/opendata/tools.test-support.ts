/** Shared helpers for the find-data tool tests: the faked OpenData, tool setup, the sample SQL, proposal and imported rent fixtures. */

import type { HostTool } from '@openstudio/assistant/loop';
import { createOpenDataClient } from './client';
import { answerOpenData, BASE, json } from './client.test-support';
import { openDataTools, type ProposedData } from './tools';

export { BASE, json };

export const KEY = `od_live_${'a'.repeat(32)}`;

/** The tools over an OpenData answering with `respond`, plus what was sent and what the hooks heard. */
export function setup(respond: (request: Request) => Response | Promise<Response>) {
  const log = answerOpenData(respond);
  const steps: { sentence: string; sql?: string }[] = [];
  const proposals: ProposedData[] = [];
  const tools = openDataTools(createOpenDataClient({ baseUrl: BASE }), KEY, {
    onStep: (sentence, sql) => steps.push({ sentence, ...(sql === undefined ? {} : { sql }) }),
    onProposal: (proposed) => proposals.push(proposed),
  });
  return { tools, log, steps, proposals };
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
