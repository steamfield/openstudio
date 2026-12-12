/** Scripted-client setup and message builders shared by the assistant reply loop tests. */
import { readFileSync } from 'node:fs';
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import { SUGGEST_TOOL } from '@openstudio/core/assistant/suggest';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { applyOperations } from '@openstudio/core/operations/apply';
import { parseProject } from '@openstudio/core/project';
import { expect } from 'vitest';
import { scriptedClient } from '../test/scripted-client';
import type { ReplyEvent, ReplyOptions } from './loop';
import type { NativeMessage, TurnEvent, TurnRequest } from './model-client';

export const REFUSAL_WARNING =
  ' A successful call resets refusals. Otherwise, the same message twice for this tool, six refusals from this tool, or eight across all tools ends the reply. Change the input or finish.';

export const history: NativeMessage[] = [
  { provider: 'openai', message: { role: 'assistant', content: 'Earlier' } },
];

export const native = (turn: number): NativeMessage => ({
  provider: 'openai',
  message: { role: 'assistant', turn },
});

export const done = (
  turn: number,
  stop: 'end' | 'toolCalls' | 'maxTokens' | 'refusal' = 'end',
): TurnEvent => ({ type: 'done', stop, native: native(turn) });

export const call = (id: string, name: string, input: unknown): TurnEvent => ({
  type: 'toolCall',
  id,
  name,
  input,
});

export const user: NativeMessage = {
  provider: 'openai',
  message: { role: 'user', content: 'Update the chart' },
};

export function setup(turns: readonly (readonly TurnEvent[])[]) {
  const client = scriptedClient(turns);
  let project = parseProject(
    readFileSync(
      new URL('../../core/src/evaluation/fixtures/revenue.studio.json', import.meta.url),
      'utf8',
    ),
  );
  const events: ReplyEvent[] = [];
  const controller = new AbortController();
  const options: ReplyOptions = {
    client,
    model: 'test-model',
    system: 'System',
    messages: history,
    request: 'Update the chart',
    tools: assistantTools(),
    project: () => project,
    apply: (operation) => {
      const result = applyOperations(project, [operation], { newId: () => 'new-id', now: () => 0 });
      if (!result.ok) return { ok: false, message: result.message };
      project = result.project;
      return {
        ok: true,
        label: result.label,
        ...(result.notice === undefined ? {} : { notice: result.notice }),
      };
    },
    sendRows: true,
    signal: controller.signal,
    onEvent: (event) => events.push(event),
  };
  return { client, options, events, controller };
}

export const request = (messages: NativeMessage[]) => ({
  model: 'test-model',
  system: 'System',
  messages,
  tools: expect.arrayContaining([
    ...assistantTools().map(({ name, description, input }) =>
      expect.objectContaining({ name, description, input }),
    ),
    expect.objectContaining(COMPUTE_TOOL),
    expect.objectContaining(SUGGEST_TOOL),
  ]),
  maxTokens: 4096,
});

export function expectRequests(actual: readonly TurnRequest[], expected: readonly unknown[]): void {
  const names = [
    ...assistantTools().map((tool) => tool.name),
    COMPUTE_TOOL.name,
    SUGGEST_TOOL.name,
  ].sort();
  for (const entry of actual) expect(entry.tools.map((tool) => tool.name).sort()).toEqual(names);
  expect(actual).toEqual(expected);
}

export function toolContent(message: NativeMessage): string {
  const body = message.message;
  if (
    typeof body !== 'object' ||
    body === null ||
    !('results' in body) ||
    !Array.isArray(body.results) ||
    typeof body.results[0]?.content !== 'string'
  )
    throw new Error('Missing tool result content');
  return body.results[0].content;
}

export const checkUser: NativeMessage = {
  provider: 'openai',
  message: { role: 'user', content: 'Check the chart' },
};

export function setupCheck(turns: readonly (readonly TurnEvent[])[]) {
  const client = scriptedClient(turns);
  let project = parseProject(
    readFileSync(
      new URL('../../core/src/evaluation/fixtures/revenue.studio.json', import.meta.url),
      'utf8',
    ),
  );
  const events: ReplyEvent[] = [];
  const controller = new AbortController();
  const options: ReplyOptions = {
    client,
    model: 'test-model',
    system: 'System',
    messages: history,
    request: 'Check the chart',
    tools: assistantTools(),
    project: () => project,
    apply: (operation) => {
      const result = applyOperations(project, [operation], { newId: () => 'new-id', now: () => 0 });
      if (!result.ok) return { ok: false, message: result.message };
      project = result.project;
      return {
        ok: true,
        label: result.label,
        ...(result.notice === undefined ? {} : { notice: result.notice }),
      };
    },
    sendRows: true,
    signal: controller.signal,
    onEvent: (event) => events.push(event),
  };
  return { client, options, events, controller };
}
