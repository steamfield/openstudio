/** Find-data mode of `runReply` when a host tool is aborted or rejects, and its tool call and turn limits. */
import { assistantTools } from '@openstudio/core/assistant/tools';
import { describe, expect, it } from 'vitest';
import { scriptedClient } from '../test/scripted-client';
import { type HostTool, type HostToolOutcome, type ReplyOptions, runReply } from './loop';
import {
  call,
  done,
  history,
  hostTool,
  native,
  project,
  setup,
} from './loop-find-data.test-support';
import type { NativeMessage, TurnEvent } from './model-client';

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

describe('find-data reply loop', () => {
  it('gives run the reply’s signal', async () => {
    const search = hostTool('find_datasets');
    const s = setup(
      [[call('c1', 'find_datasets'), done(1, 'toolCalls')], [done(2)]],
      [search.tool],
    );
    await runReply(s.options);
    expect(search.runs).toHaveLength(1);
    expect(search.runs[0].signal).toBe(s.options.signal);
  });

  it('ends stopped with the input history unchanged when the reply is aborted while a host tool is awaited', async () => {
    const history: NativeMessage[] = [
      { provider: 'openai', message: { role: 'user', content: 'Earlier request' } },
      native(0),
    ];
    let abortWhileRunning = () => {};
    const search = hostTool('find_datasets', async () => {
      abortWhileRunning();
      return { ok: true, content: 'finished after the abort' };
    });
    const s = setup(
      [[call('c1', 'find_datasets'), done(1, 'toolCalls')], [done(2)]],
      [search.tool],
    );
    abortWhileRunning = () => s.controller.abort();
    const result = await runReply({ ...s.options, messages: history });
    expect(result).toEqual({ ending: { kind: 'stopped' }, messages: history, changes: [] });
    expect(s.client.requests).toHaveLength(1);
  });

  it('counts a host tool rejecting with the abort error as stopped', async () => {
    let abortWhileRunning = () => {};
    const search = hostTool('find_datasets', async (_input, signal) => {
      abortWhileRunning();
      throw signal.reason;
    });
    const s = setup(
      [[call('c1', 'find_datasets'), done(1, 'toolCalls')], [done(2)]],
      [search.tool],
    );
    abortWhileRunning = () => s.controller.abort();
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'stopped' },
      messages: [],
      changes: [],
    });
  });

  it('rejects runReply with the error when a host tool rejects for any other reason', async () => {
    const failure = new Error('socket hang up');
    const search = hostTool('find_datasets', async () => {
      throw failure;
    });
    const s = setup(
      [[call('c1', 'find_datasets'), done(1, 'toolCalls')], [done(2)]],
      [search.tool],
    );
    await expect(runReply(s.options)).rejects.toBe(failure);
  });

  it('ends with the toolCalls limit on the 601st call in one turn', async () => {
    const search = hostTool('find_datasets');
    const calls = Array.from({ length: 601 }, (_, index) => call(`c${index}`, 'find_datasets'));
    const s = setup([[...calls, done(1, 'toolCalls')]], [search.tool]);
    expect((await runReply(s.options)).ending).toEqual({ kind: 'limit', which: 'toolCalls' });
    expect(search.runs).toHaveLength(600);
  });

  it('finishes in order after thirteen search rounds', async () => {
    const search = hostTool('find_datasets', async (input) => ({
      ok: true,
      content: `Datasets for ${JSON.stringify(input)}`,
    }));
    const queries = Array.from({ length: 13 }, (_, index) => `rent ${index + 1}`);
    const s = setup(
      [
        ...queries.map((query, index) => [
          call(`c${index}`, 'find_datasets', { query }),
          done(index + 1, 'toolCalls'),
        ]),
        [done(14)],
      ],
      [search.tool],
    );
    const result = await runReply(s.options);
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [
        { provider: 'openai', message: { role: 'user', content: 'Find rent data' } },
        ...queries.flatMap((query, index) => [
          native(index + 1),
          {
            provider: 'openai',
            message: {
              role: 'tool',
              results: [
                {
                  id: `c${index}`,
                  name: 'find_datasets',
                  content: `Datasets for {"query":"${query}"}`,
                  isError: false,
                },
              ],
            },
          },
        ]),
        native(14),
      ],
      changes: [],
    });
    expect(search.runs.map((run) => run.input)).toEqual(queries.map((query) => ({ query })));
    expect(s.settled).toEqual(queries.map(() => ['find_datasets', true]));
    expect(s.client.requests).toHaveLength(14);
  });

  it('ends with the turns limit on the 200th tool turn', async () => {
    const search = hostTool('find_datasets');
    const turns = Array.from({ length: 200 }, (_, index) => [
      call(`c${index}`, 'find_datasets'),
      done(index + 1, 'toolCalls'),
    ]);
    const s = setup(turns, [search.tool]);
    expect((await runReply(s.options)).ending).toEqual({ kind: 'limit', which: 'turns' });
    expect(s.client.requests).toHaveLength(200);
    expect(search.runs).toHaveLength(200);
  });
});

describe('find-data abort while a host tool is awaited', () => {
  it.each([
    [
      'an ending outcome',
      { ok: false, message: 'Key rejected.', end: true, cause: new Error('401') },
    ],
    ['a successful outcome', { ok: true, content: 'hud/fair-market-rents' }],
  ] as const)(
    'ends stopped instead of acting on %s, and reports no settled call',
    async (_label, late) => {
      const s = abortedWhileAwaiting(late);
      expect(await runReply(s.options)).toEqual({
        ending: { kind: 'stopped' },
        messages: history,
        changes: [],
      });
      expect(s.settled).toEqual([]);
    },
  );
});
