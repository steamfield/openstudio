/** Shared custom-provider connection and recorded reply boundaries for assistant tests. */
import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { toolName } from '@openstudio/core/assistant/tools';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { renderStudio } from './studio';

/** The endpoint used by recorded assistant tests. */
export const ASSISTANT_HOST = 'http://localhost:11434';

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
  return title.exchanges.map(
    (exchange) => () =>
      sseResponse(
        exchange.events.map(({ frame }) =>
          frame
            .replace('text_set', toolName(call.name))
            .replace(
              JSON.stringify(JSON.stringify({ key: 'title', text: 'Assistant title' })),
              JSON.stringify(JSON.stringify(call.input)),
            ),
        ),
        exchange.status,
      ),
  );
}
