/** Scripted-client setup and candidate event builders shared by the candidates-mode reply loop tests. */
import { readFileSync } from 'node:fs';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { parseProject, type StudioProject } from '@openstudio/core/project';
import { scriptedClient } from '../test/scripted-client';
import type { ReplyEvent, ReplyOptions } from './loop';
import type { NativeMessage, ToolResult, TurnEvent } from './model-client';

export const REFUSAL_WARNING =
  ' A successful call resets refusals. Otherwise, the same message twice for this tool, six refusals from this tool, or eight across all tools ends the reply. Change the input or finish.';

export const native = (turn: number): NativeMessage => ({
  provider: 'openai',
  message: { role: 'assistant', turn },
});

export const done = (turn: number, stop: 'end' | 'toolCalls' = 'end'): TurnEvent => ({
  type: 'done',
  stop,
  native: native(turn),
});

export const call = (id: string, name: string, input: unknown): TurnEvent => ({
  type: 'toolCall',
  id,
  name,
  input,
});

export const start = (id: string, title: string, caption = 'A caption'): TurnEvent =>
  call(id, 'start_candidate', { title, caption });

export const setTitle = (id: string, text: string): TurnEvent =>
  call(id, 'text_set', { key: 'title', text });

export const titleChange = (text: string) => ({
  operation: 'text.set',
  label: `Set the title to “${text}”`,
});

export const base = parseProject(
  readFileSync(
    new URL('../../core/src/evaluation/fixtures/revenue.studio.json', import.meta.url),
    'utf8',
  ),
);

/** A candidates-mode reply whose `apply` writes to a fresh copy per candidate, as the session does. */
export function setup(turns: readonly (readonly TurnEvent[])[], mode?: ReplyOptions['mode']) {
  const client = scriptedClient(turns);
  let scratch: StudioProject = base;
  const applied: { candidate: number; call: OperationCall }[] = [];
  const events: ReplyEvent[] = [];
  let candidate = 0;
  const options: ReplyOptions = {
    client,
    model: 'test-model',
    system: 'System',
    messages: [],
    request: 'Show revenue',
    tools: assistantTools(),
    project: () => scratch,
    apply: (operation) => {
      const result = applyOperation(scratch, operation, { newId: () => 'id', now: () => 0 });
      if (!result.ok) return { ok: false, message: result.message };
      applied.push({ candidate, call: operation });
      scratch = result.project;
      return { ok: true, label: result.label };
    },
    sendRows: true,
    signal: new AbortController().signal,
    onEvent: (event) => {
      events.push(event);
      if (event.type === 'candidate') {
        candidate += 1;
        scratch = base;
      }
    },
    ...(mode === undefined ? {} : { mode }),
  };
  return { client, options, events, applied };
}

/** The tool results the loop sent back in the request after `turn`. */
export function toolResultsAfter(s: ReturnType<typeof setup>, turn: number): ToolResult[] {
  const message = s.client.requests[turn].messages.at(-1)?.message;
  if (typeof message !== 'object' || message === null || !('results' in message))
    throw new Error(`Expected tool results in request ${turn + 1}.`);
  return message.results as ToolResult[];
}
