/** Shared fixtures for the new-chart suggestion browser tests: the request text, candidate captions, the provider stub, failed turn and the connect and suggest helpers. */

import candidates from '@openstudio/assistant/test/recordings/openai/session-candidates.json';
import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { expect, onTestFinished } from 'vitest';
import { MODEL_BASE, stubCustomModel } from '../test/network/models';
import type { Studio } from '../test/visualize-step';

export const HEADING = 'Request';

export const REQUEST = 'Show how revenue compares across companies';

export const TITLES = ['Revenue by company', 'Revenue trend', 'Revenue by firm'];

export const CAPTIONS = ['Compares each company', 'Shows the change over time', 'Names each firm'];

export function provider(
  exchanges: readonly RecordedExchange[] = candidates.exchanges,
  holdAt = -1,
) {
  let turn = 0;
  let heldSignal: AbortSignal | undefined;
  const held = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const { bodies: requests } = stubCustomModel<unknown>([], {
    rest: (_body, signal) => {
      const current = turn++;
      if (current === holdAt) {
        heldSignal = signal;
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            held.resolve();
            // Hold cancellation settlement so the next message must work before finally runs.
            signal.addEventListener(
              'abort',
              () => {
                void release.promise.then(() => controller.error(signal.reason));
              },
              { once: true },
            );
          },
        });
        return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
      }
      const exchange = exchanges[current];
      if (!exchange) throw new Error('No recorded candidate response remains.');
      if (exchange.status !== 200)
        return new Response(exchange.events.map(({ frame }) => frame).join(''), {
          status: exchange.status,
          headers: { 'content-type': 'application/json' },
        });
      return sseResponse(
        exchange.events.map(({ frame }) => frame),
        exchange.status,
        signal,
      );
    },
  });
  onTestFinished(() => release.resolve());
  return {
    requests,
    held: held.promise,
    release: () => release.resolve(),
    aborted: () => heldSignal?.aborted === true,
  };
}

export async function connect(studio: Studio, remember = false) {
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Base URL', exact: true }).fill(MODEL_BASE);
  await studio.getByLabelText('Key, if it needs one', { exact: true }).fill('FAKE-5B-TEST-KEY');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  if (remember) await studio.getByText('Remember on this device', { exact: true }).click();
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
}

export async function suggest(studio: Studio) {
  await studio.getByRole('textbox', { name: HEADING, exact: true }).fill(REQUEST);
  await studio
    .getByRole('region', { name: 'Assistant request', exact: true })
    .getByRole('button', { name: 'Suggest from this request', exact: true })
    .click();
}
