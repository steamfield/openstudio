/** Find-data mode of `runReply`, plus the other modes' handling of `hostTools`, driven through a scripted `ModelClient`. */

import { readFileSync } from 'node:fs';
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { parseProject } from '@openstudio/core/project';
import { describe, expect, it, vi } from 'vitest';
import { scriptedClient } from '../test/scripted-client';
import {
  FIND_DATA_LIMITS,
  FIND_DATA_PROMPT,
  type HostTool,
  type HostToolOutcome,
  type ReplyOptions,
  runReply,
} from './loop';
import type { NativeMessage, ToolResult, TurnEvent } from './model-client';

const REFUSAL_WARNING =
  ' A successful call resets refusals. Otherwise, the same message twice for this tool, six refusals from this tool, or eight across all tools ends the reply. Change the input or finish.';

const native = (turn: number): NativeMessage => ({
  provider: 'openai',
  message: { role: 'assistant', turn },
});
const done = (turn: number, stop: 'end' | 'toolCalls' = 'end'): TurnEvent => ({
  type: 'done',
  stop,
  native: native(turn),
});
const call = (id: string, name: string, input: unknown = { query: 'rent' }): TurnEvent => ({
  type: 'toolCall',
  id,
  name,
  input,
});

const UNKNOWN_TOOL = 'Unknown tool. Call one of the tools in this request.';

const project = parseProject(
  readFileSync(
    new URL('../../core/src/evaluation/fixtures/revenue.studio.json', import.meta.url),
    'utf8',
  ),
);

/** A host tool whose `run` is `behavior`, recording each input and the signal it was given. */
function hostTool(
  name: string,
  behavior: (input: unknown, signal: AbortSignal) => Promise<HostToolOutcome> = async () => ({
    ok: true,
    content: `${name} result`,
  }),
) {
  const runs: { input: unknown; signal: AbortSignal }[] = [];
  const tool: HostTool = {
    definition: {
      name,
      description: `The ${name} host tool.`,
      input: { type: 'object', properties: { query: { type: 'string' } } },
    },
    run: (input, signal) => {
      runs.push({ input, signal });
      return behavior(input, signal);
    },
  };
  return { tool, runs };
}

/** A reply in `mode` (find-data by default) against a scripted model, with an `options.system` that must not be used. */
function setup(
  turns: readonly (readonly TurnEvent[])[],
  hostTools: readonly HostTool[] | undefined,
  mode: ReplyOptions['mode'] = 'find-data',
) {
  const client = scriptedClient(turns);
  const controller = new AbortController();
  const settled: [string, boolean][] = [];
  const options: ReplyOptions = {
    client,
    model: 'test-model',
    system: 'Edit mode system',
    messages: [],
    request: 'Find rent data',
    tools: assistantTools(),
    project: () => project,
    apply: () => ({ ok: false, message: 'apply is unused here' }),
    sendRows: true,
    signal: controller.signal,
    onEvent: () => {},
    onToolSettled: (name, ok) => settled.push([name, ok]),
    mode,
    ...(hostTools === undefined ? {} : { hostTools }),
  };
  return { client, controller, options, settled };
}

/** The tool results the loop sent back in the request after `turn`. */
function toolResultsAfter(s: ReturnType<typeof setup>, turn: number): ToolResult[] {
  const message = s.client.requests[turn].messages.at(-1)?.message;
  if (typeof message !== 'object' || message === null || !('results' in message))
    throw new Error(`Expected tool results in request ${turn + 1}.`);
  return message.results as ToolResult[];
}

describe('find-data reply loop', () => {
  it('offers exactly the host tools and FIND_DATA_PROMPT, ignoring options.system and options.tools', async () => {
    const search = hostTool('find_datasets');
    const propose = hostTool('propose_data');
    const s = setup([[done(1)]], [search.tool, propose.tool]);
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'done' },
      messages: [
        { provider: 'openai', message: { role: 'user', content: 'Find rent data' } },
        native(1),
      ],
      changes: [],
    });
    expect(s.client.requests).toHaveLength(1);
    expect(s.client.requests[0].tools).toEqual([search.tool.definition, propose.tool.definition]);
    expect(s.client.requests[0].system).toBe(FIND_DATA_PROMPT);
    expect(s.client.requests[0].maxTokens).toBe(FIND_DATA_LIMITS.maxTokens);
  });

  it.each([
    'find_datasets',
    'describe_dataset',
    'preview_query',
  ])('allows identical %s reads to execute twice', async (name) => {
    const read = hostTool(name, async () => ({ ok: true, content: 'Fresh data' }));
    const s = setup(
      [[call('a', name), done(1, 'toolCalls')], [call('b', name), done(2, 'toolCalls')], [done(3)]],
      [read.tool],
    );
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(result.changes).toEqual([]);
    expect(read.runs.map(({ input }) => input)).toEqual([{ query: 'rent' }, { query: 'rent' }]);
    expect([1, 2].flatMap((turn) => toolResultsAfter(s, turn))).toEqual([
      { id: 'a', name, content: 'Fresh data', isError: false },
      { id: 'b', name, content: 'Fresh data', isError: false },
    ]);
  });

  it('guards proposals by nested JSON values, ignoring object key order but preserving array order', async () => {
    const propose = hostTool('propose_data');
    const inputs = [
      { query: { params: [null, { a: true, b: 'rent' }], sql: 'select rent' } },
      { query: { sql: 'select rent', params: [null, { b: 'rent', a: true }] } },
      { query: { sql: 'select rent', params: [null, { b: 'income', a: true }] } },
      { query: { sql: 'select rent', params: [{ b: 'income', a: true }, null] } },
    ];
    const s = setup(
      [
        [...inputs.map((input, i) => call(String(i), 'propose_data', input)), done(1, 'toolCalls')],
        [done(2)],
      ],
      [propose.tool],
    );
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(result.changes).toEqual([]);
    expect(propose.runs.map(({ input }) => input)).toEqual([inputs[0], inputs[2], inputs[3]]);
    expect(toolResultsAfter(s, 1)).toEqual([
      { id: '0', name: 'propose_data', content: 'propose_data result', isError: false },
      {
        id: '1',
        name: 'propose_data',
        content:
          'propose_data failed: You already made that exact call in this reply. Make a different change or finish.' +
          REFUSAL_WARNING,
        isError: true,
      },
      { id: '2', name: 'propose_data', content: 'propose_data result', isError: false },
      { id: '3', name: 'propose_data', content: 'propose_data result', isError: false },
    ]);
  });

  it('offers no tools when hostTools is missing', async () => {
    const s = setup([[done(1)]], undefined);
    expect((await runReply(s.options)).ending).toEqual({ kind: 'done' });
    expect(s.client.requests[0].tools).toEqual([]);
    expect(s.client.requests[0].system).toBe(FIND_DATA_PROMPT);
  });

  it('answers a call to a name that is no host tool with Unknown tool, including compute, suggest, candidate and operation tools', async () => {
    const search = hostTool('find_datasets');
    const strangers = [
      'mystery_tool',
      COMPUTE_TOOL.name,
      'suggest_text',
      'start_candidate',
      'text_set',
    ];
    const s = setup(
      [[...strangers.map((name) => call(`id-${name}`, name, {})), done(1, 'toolCalls')], [done(2)]],
      [search.tool],
    );
    expect((await runReply(s.options)).ending).toEqual({ kind: 'done' });
    expect(toolResultsAfter(s, 1)).toEqual(
      strangers.map((name) => ({
        id: `id-${name}`,
        name,
        content: `${name} failed: ${UNKNOWN_TOOL}${REFUSAL_WARNING}`,
        isError: true,
      })),
    );
    expect(search.runs).toEqual([]);
    expect(s.settled).toEqual(strangers.map((name) => [name, false]));
  });

  it('sends an ok outcome’s content back as that call’s tool result', async () => {
    const search = hostTool('find_datasets', async () => ({
      ok: true,
      content: 'hud/fair-market-rents',
    }));
    const s = setup(
      [[call('c1', 'find_datasets', { query: 'rent' }), done(1, 'toolCalls')], [done(2)]],
      [search.tool],
    );
    expect((await runReply(s.options)).ending).toEqual({ kind: 'done' });
    expect(search.runs.map((run) => run.input)).toEqual([{ query: 'rent' }]);
    expect(toolResultsAfter(s, 1)).toEqual([
      { id: 'c1', name: 'find_datasets', content: 'hud/fair-market-rents', isError: false },
    ]);
    expect(s.settled).toEqual([['find_datasets', true]]);
  });

  it('sends a refusal back as an error result and lets the tool succeed after two refusals', async () => {
    const outcomes: HostToolOutcome[] = [
      { ok: false, message: 'Query is empty.' },
      { ok: false, message: 'Query is too long.' },
      { ok: true, content: 'found it' },
    ];
    const search = hostTool('find_datasets', async () => outcomes.shift() as HostToolOutcome);
    const s = setup(
      [
        [
          call('c1', 'find_datasets'),
          call('c2', 'find_datasets'),
          call('c3', 'find_datasets'),
          done(1, 'toolCalls'),
        ],
        [done(2)],
      ],
      [search.tool],
    );
    expect((await runReply(s.options)).ending).toEqual({ kind: 'done' });
    expect(toolResultsAfter(s, 1)).toEqual([
      {
        id: 'c1',
        name: 'find_datasets',
        content: `find_datasets failed: Query is empty.${REFUSAL_WARNING}`,
        isError: true,
      },
      {
        id: 'c2',
        name: 'find_datasets',
        content: `find_datasets failed: Query is too long.${REFUSAL_WARNING}`,
        isError: true,
      },
      { id: 'c3', name: 'find_datasets', content: 'found it', isError: false },
    ]);
    expect(s.settled).toEqual([
      ['find_datasets', false],
      ['find_datasets', false],
      ['find_datasets', true],
    ]);
  });

  it('ends failed on the second identical refusal from one tool, naming the tool and its last message', async () => {
    const search = hostTool('find_datasets', async () => ({
      ok: false,
      message: 'Query is empty.',
    }));
    const s = setup(
      [
        [
          call('c1', 'find_datasets'),
          call('c2', 'find_datasets'),
          call('c3', 'find_datasets'),
          call('c4', 'find_datasets'),
          done(1, 'toolCalls'),
        ],
      ],
      [search.tool],
    );
    const result = await runReply(s.options);
    expect(result).toEqual({
      ending: { kind: 'failed', operation: 'find_datasets', message: 'Query is empty.' },
      messages: [],
      changes: [],
    });
    expect(search.runs.map(({ input }) => input)).toEqual([{ query: 'rent' }, { query: 'rent' }]);
    expect(s.client.requests).toHaveLength(1);
  });

  it('ends hostEnded with the tool, message and the same cause object, and sends no further request', async () => {
    const cause = new Error('The OpenData key was rejected.');
    const search = hostTool('find_datasets', async () => ({
      ok: false,
      message: 'Your OpenData key was rejected. Add a new one in settings.',
      end: true,
      cause,
    }));
    const never = hostTool('describe_dataset');
    const s = setup(
      [
        [call('c1', 'find_datasets'), call('c2', 'describe_dataset'), done(1, 'toolCalls')],
        [done(2)],
      ],
      [search.tool, never.tool],
    );
    const history: NativeMessage[] = [
      { provider: 'openai', message: { role: 'user', content: 'Earlier request' } },
      native(0),
    ];
    const result = await runReply({ ...s.options, messages: history });
    expect(result).toEqual({
      ending: {
        kind: 'hostEnded',
        tool: 'find_datasets',
        message: 'Your OpenData key was rejected. Add a new one in settings.',
        cause,
      },
      messages: history,
      changes: [],
    });
    expect(result.ending.kind === 'hostEnded' && result.ending.cause).toBe(cause);
    expect(s.client.requests).toHaveLength(1);
    expect(never.runs).toEqual([]);
    expect(s.settled).toEqual([['find_datasets', false]]);
  });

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

  it('gives a raw-string tool input the invalid-JSON failure without running the tool', async () => {
    const search = hostTool('find_datasets');
    const s = setup(
      [[call('c1', 'find_datasets', '{"query": "re'), done(1, 'toolCalls')], [done(2)]],
      [search.tool],
    );
    expect((await runReply(s.options)).ending).toEqual({ kind: 'done' });
    expect(search.runs).toEqual([]);
    expect(toolResultsAfter(s, 1)).toEqual([
      {
        id: 'c1',
        name: 'find_datasets',
        content:
          "find_datasets failed: Invalid JSON arguments. Send one JSON object that matches the tool's input schema." +
          REFUSAL_WARNING,
        isError: true,
      },
    ]);
    expect(s.settled).toEqual([['find_datasets', false]]);
  });

  it('runs two host calls from one turn one at a time, in call order', async () => {
    let releaseFirst = (_outcome: HostToolOutcome) => {};
    const started: string[] = [];
    const first = hostTool('find_datasets', () => {
      started.push('find_datasets');
      return new Promise<HostToolOutcome>((resolve) => {
        releaseFirst = resolve;
      });
    });
    const second = hostTool('describe_dataset', async () => {
      started.push('describe_dataset');
      return { ok: true, content: 'described' };
    });
    const s = setup(
      [
        [call('c1', 'find_datasets'), call('c2', 'describe_dataset'), done(1, 'toolCalls')],
        [done(2)],
      ],
      [first.tool, second.tool],
    );
    const reply = runReply(s.options);
    await vi.waitFor(() => expect(started).toEqual(['find_datasets']));
    expect(second.runs).toEqual([]);
    releaseFirst({ ok: true, content: 'found' });
    expect((await reply).ending).toEqual({ kind: 'done' });
    expect(started).toEqual(['find_datasets', 'describe_dataset']);
    expect(toolResultsAfter(s, 1)).toEqual([
      { id: 'c1', name: 'find_datasets', content: 'found', isError: false },
      { id: 'c2', name: 'describe_dataset', content: 'described', isError: false },
    ]);
  });

  it('ends with the toolCalls limit on the 17th call in one turn', async () => {
    expect(FIND_DATA_LIMITS).toEqual({ toolCalls: 16, turns: 12, maxTokens: 4096 });
    const search = hostTool('find_datasets');
    const calls = Array.from({ length: 17 }, (_, index) => call(`c${index}`, 'find_datasets'));
    const s = setup([[...calls, done(1, 'toolCalls')]], [search.tool]);
    expect((await runReply(s.options)).ending).toEqual({ kind: 'limit', which: 'toolCalls' });
    expect(search.runs).toHaveLength(16);
  });

  it('ends with the turns limit on the 12th tool turn', async () => {
    const search = hostTool('find_datasets');
    const turns = Array.from({ length: 12 }, (_, index) => [
      call(`c${index}`, 'find_datasets'),
      done(index + 1, 'toolCalls'),
    ]);
    const s = setup(turns, [search.tool]);
    expect((await runReply(s.options)).ending).toEqual({ kind: 'limit', which: 'turns' });
    expect(s.client.requests).toHaveLength(12);
    expect(search.runs).toHaveLength(12);
  });
});

describe('hostTools outside find-data mode', () => {
  it.each([
    'edit',
    'candidates',
  ] as const)('neither offers nor dispatches host tools in %s mode', async (mode) => {
    const search = hostTool('find_datasets');
    const withHost = setup(
      [[call('c1', 'find_datasets'), done(1, 'toolCalls')], [done(2)]],
      [search.tool],
      mode,
    );
    const without = setup([[done(1)]], undefined, mode);
    await runReply(without.options);
    await runReply(withHost.options);
    expect(withHost.client.requests[0].tools).toEqual(without.client.requests[0].tools);
    expect(withHost.client.requests[0].tools.map((tool) => tool.name)).not.toContain(
      'find_datasets',
    );
    expect(withHost.client.requests[0].system).not.toBe(FIND_DATA_PROMPT);
    expect(search.runs).toEqual([]);
    expect(toolResultsAfter(withHost, 1)).toEqual([
      {
        id: 'c1',
        name: 'find_datasets',
        content: `find_datasets failed: ${UNKNOWN_TOOL}${REFUSAL_WARNING}`,
        isError: true,
      },
    ]);
  });
});
