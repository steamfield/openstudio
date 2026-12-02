/** Shared custom-provider connection and recorded reply boundaries for assistant tests. */
import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { toolName } from '@openstudio/core/assistant/tools';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { renderStudio } from './studio';

/** The endpoint used by recorded assistant tests. */
export const ASSISTANT_HOST = 'http://localhost:11434';

/**
 * Loads the lazily imported assistant panel and what it imports, for a file's `beforeAll`. On a cold
 * dev server the first load is transformed module by module, which on CI's small runners took most
 * of the first test's 15 s; loading it in a hook keeps that out of every test's own time.
 */
export async function warmAssistantPanel(): Promise<void> {
  await import('../assistant/AssistantPanel');
}

/** How long {@link warmAssistantPanel} may take: a cold transform, not a wait on the app. */
export const WARM_ASSISTANT_TIMEOUT = 60_000;

/** Connects the visible assistant to the recorded endpoint, remembering an optional key. */
export async function connectEndpoint(
  studio: Awaited<ReturnType<typeof renderStudio>>,
  { key }: { key?: string } = {},
) {
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Base URL', exact: true }).fill(`${ASSISTANT_HOST}/v1`);
  if (key) {
    await studio.getByLabelText('Key, if it needs one', { exact: true }).fill(key);
    await studio.getByText('Remember on this device', { exact: true }).click();
  }
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
}

/** Builds one tool-call exchange and its final reply using the registered tool name. */
export function recordedReply(call: OperationCall): (() => Response)[] {
  return recordedCalls([call]);
}

/**
 * Builds one reply that makes each call in its own tool-call exchange, in order, then gives the
 * recording's final text, so each change lands separately while the reply runs.
 */
export function recordedCalls(calls: readonly OperationCall[]): (() => Response)[] {
  const [toolExchange, finalExchange] = title.exchanges;
  const exchange =
    ({ events, status }: typeof toolExchange, edit: (frame: string) => string) =>
    () =>
      sseResponse(
        events.map(({ frame }) => edit(frame)),
        status,
      );
  return [
    ...calls.map((call, index) =>
      exchange(toolExchange, (frame) =>
        frame
          .replace('call_set_title', `call_set_title_${index}`)
          .replace('text_set', toolName(call.name))
          .replace(
            JSON.stringify(JSON.stringify({ key: 'title', text: 'Assistant title' })),
            JSON.stringify(JSON.stringify(call.input)),
          ),
      ),
    ),
    exchange(finalExchange, (frame) => frame),
  ];
}
