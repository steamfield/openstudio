/** Find-data `runReply` regressions: an abort while a host tool is awaited wins over whatever it resolves. */

import { readFileSync } from 'node:fs';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { parseProject } from '@openstudio/core/project';
import { describe, expect, it } from 'vitest';
import { scriptedClient } from '../test/scripted-client';
import { type HostTool, type HostToolOutcome, type ReplyOptions, runReply } from './loop';
import type { NativeMessage, TurnEvent } from './model-client';

const project = parseProject(
  readFileSync(
    new URL('../../core/src/evaluation/fixtures/revenue.studio.json', import.meta.url),
    'utf8',
  ),
);

const history: NativeMessage[] = [
  { provider: 'openai', message: { role: 'user', content: 'Earlier request' } },
  { provider: 'openai', message: { role: 'assistant', turn: 0 } },
];

/**
 * A find-data reply whose one `find_datasets` call is the turn's last; the tool aborts the reply
 * and then resolves `late`, so only the loop's own abort check can keep `late` from ending it.
 */
function abortedWhileAwaiting(late: HostToolOutcome) {
  const controller = new AbortController();
  const settled: [string, boolean][] = [];
  const turn: TurnEvent[] = [
    { type: 'toolCall', id: 'c1', name: 'find_datasets', input: { query: 'rent' } },
    {
      type: 'done',
      stop: 'toolCalls',
      native: { provider: 'openai', message: { role: 'assistant', turn: 1 } },
    },
  ];
  const search: HostTool = {
    definition: { name: 'find_datasets', description: 'Search.', input: { type: 'object' } },
    run: async () => {
      controller.abort();
      return late;
    },
  };
  const options: ReplyOptions = {
    client: scriptedClient([turn]),
    model: 'test-model',
    system: 'Edit mode system',
    messages: history,
    request: 'Find rent data',
    tools: assistantTools(),
    project: () => project,
    apply: () => ({ ok: false, message: 'apply is unused here' }),
    sendRows: true,
    signal: controller.signal,
    onEvent: () => {},
    onToolSettled: (name, ok) => settled.push([name, ok]),
    mode: 'find-data',
    hostTools: [search],
  };
  return { options, settled };
}

describe('find-data abort while a host tool is awaited', () => {
  it.each([
    [
      'an ending outcome',
      { ok: false, message: 'Key rejected.', end: true, cause: new Error('401') },
    ],
    ['a successful outcome', { ok: true, content: 'hud/fair-market-rents' }],
  ] as const)('ends stopped instead of acting on %s, and reports no settled call', async (_label, late) => {
    const s = abortedWhileAwaiting(late);
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes: [],
    });
    expect(s.settled).toEqual([]);
  });
});
