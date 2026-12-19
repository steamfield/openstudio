/** Shared custom-provider connection and recorded reply boundaries for assistant tests. */
import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { toolName } from '@openstudio/core/assistant/tools';
import type { OperationCall } from '@openstudio/core/operations/types';
import { expect } from 'vitest';
import { MODEL_ORIGIN } from './network/models';
import type { renderStudio } from './studio';

/** The endpoint used by recorded assistant tests. */
export const ASSISTANT_HOST = MODEL_ORIGIN;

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

/** Opens row-sharing options from the compact composer action. */
export async function openSentOptions(studio: Awaited<ReturnType<typeof renderStudio>>) {
  await studio.getByRole('button', { name: /^What is sent: (no rows|rows)(, images)?$/ }).click();
  const options = studio.getByRole('dialog', { name: 'What is sent', exact: true });
  await expect.element(options).toBeVisible();
  return options;
}

/** Opens the existing exact request dialog through the row-sharing popover. */
export async function seeSentPreview(studio: Awaited<ReturnType<typeof renderStudio>>) {
  const options = await openSentOptions(studio);
  await options.getByRole('button', { name: 'See exactly what is sent', exact: true }).click();
}

/** Opens provider details and connection actions from the panel header. */
export async function openProviderMenu(studio: Awaited<ReturnType<typeof renderStudio>>) {
  await studio.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  const menu = studio.getByRole('dialog', { name: 'Provider, key and cost', exact: true });
  await expect.element(menu).toBeVisible();
  return menu;
}

/** Forgets the connected key through the provider menu. */
export async function forgetProvider(studio: Awaited<ReturnType<typeof renderStudio>>) {
  const menu = await openProviderMenu(studio);
  await menu.getByRole('button', { name: 'Forget key', exact: true }).click();
}

/** Starts provider setup through the provider menu. */
export async function changeProvider(studio: Awaited<ReturnType<typeof renderStudio>>) {
  const menu = await openProviderMenu(studio);
  await menu.getByRole('button', { name: 'Change provider', exact: true }).click();
}

/** Closes the open assistant from its panel. */
export async function closePanel(studio: Awaited<ReturnType<typeof renderStudio>>) {
  await studio.getByRole('button', { name: 'Close the assistant', exact: true }).click();
}
