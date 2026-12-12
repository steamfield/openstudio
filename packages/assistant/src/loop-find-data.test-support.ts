/** Host tool, project and scripted-client setup shared by the find-data reply loop tests. */
import { readFileSync } from 'node:fs';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { parseProject } from '@openstudio/core/project';
import { scriptedClient } from '../test/scripted-client';
import type { HostTool, HostToolOutcome, ReplyOptions } from './loop';
import type { NativeMessage, TurnEvent } from './model-client';

export const native = (turn: number): NativeMessage => ({
  provider: 'openai',
  message: { role: 'assistant', turn },
});

export const done = (turn: number, stop: 'end' | 'toolCalls' = 'end'): TurnEvent => ({
  type: 'done',
  stop,
  native: native(turn),
});

export const call = (id: string, name: string, input: unknown = { query: 'rent' }): TurnEvent => ({
  type: 'toolCall',
  id,
  name,
  input,
});

export const project = parseProject(
  readFileSync(
    new URL('../../core/src/evaluation/fixtures/revenue.studio.json', import.meta.url),
    'utf8',
  ),
);

/** A host tool whose `run` is `behavior`, recording each input and the signal it was given. */
export function hostTool(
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
export function setup(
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

export const history: NativeMessage[] = [
  { provider: 'openai', message: { role: 'user', content: 'Earlier request' } },
  { provider: 'openai', message: { role: 'assistant', turn: 0 } },
];
