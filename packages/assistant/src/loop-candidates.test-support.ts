import { historicalProjectText } from '../test/project-fixtures';
import { call } from './loop.test-support';

export { call, done, native, REFUSAL_WARNING } from './loop.test-support';

/** Scripted-client setup and candidate event builders shared by the candidates-mode reply loop tests. */
import { assistantTools } from '@openstudio/core/assistant/tools';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { parseProject, type StudioProject } from '@openstudio/core/project';
import { scriptedClient } from '../test/scripted-client';
import type { ReplyEvent, ReplyOptions } from './loop';
import type { TurnEvent } from './model-client';

export const start = (id: string, title: string, caption = 'A caption'): TurnEvent =>
  call(id, 'start_candidate', { title, caption });

export const setTitle = (id: string, text: string): TurnEvent =>
  call(id, 'text_set', { key: 'title', text });

export const titleChange = (text: string) => ({
  operation: 'text.set',
  label: `Set the title to “${text}”`,
});

export const base = parseProject(historicalProjectText('revenue.studio.json'));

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

export { toolResultsAfter } from './loop.test-support';
