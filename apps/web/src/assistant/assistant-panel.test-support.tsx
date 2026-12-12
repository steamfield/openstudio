/** Shared helpers for the assistant panel browser tests: opening the panel, replaying recorded replies and the stop and failure fixtures. */

import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { expect, vi } from 'vitest';
import { renderStudio } from '../test/studio';

export const encoder = new TextEncoder();

export async function panel(
  responses: (() => Response)[] = [],
  models: () => Response | Promise<Response> = () =>
    Response.json({ data: [{ id: 'test-model' }] }),
  remember = false,
) {
  const original = globalThis.fetch;
  const bodies: unknown[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (
      !request.url.startsWith('http://assistant.test/') &&
      !request.url.startsWith('https://openrouter.ai/')
    )
      return original(input, init);
    if (request.method === 'GET') return models();
    bodies.push(await request.json());
    const next = responses.shift();
    if (!next) throw new Error('No recorded provider response remains.');
    return next();
  });
  const studio = await renderStudio({ viewport: { width: 1440, height: 900 } });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://assistant.test/v1');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  if (remember) await studio.getByText('Remember on this device', { exact: true }).click();
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  const log = studio.getByRole('log');
  return { ...studio, request, log, bodies };
}

export function replay(exchange: RecordedExchange) {
  return () =>
    sseResponse(
      exchange.events.map(({ frame }) => frame),
      exchange.status,
    );
}

export function held() {
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(next) {
      controller = next;
    },
  });
  return {
    response: () => new Response(stream, { headers: { 'content-type': 'text/event-stream' } }),
    push: (frame: string) => controller.enqueue(encoder.encode(frame)),
    end: () => {
      controller.enqueue(
        encoder.encode(
          'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
        ),
      );
      controller.close();
    },
  };
}

export const delta = (text: string) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text }, finish_reason: null }] })}\n\n`;

export const STOP_FRAME =
  'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';

export function lastUserContent(body: unknown): unknown {
  return (body as { messages: { role: string; content: unknown }[] }).messages.at(-1)?.content;
}

/** The history a body sends ahead of its new request: every message but the last. */
export function historyOf(body: unknown): unknown {
  return (body as { messages: unknown[] }).messages.slice(0, -1);
}

/** The canvas toolbar's Undo or Redo, which steps the editor's history directly. */
export function editorHistoryButton(
  studio: Awaited<ReturnType<typeof panel>>,
  name: 'Undo' | 'Redo',
) {
  return studio.getByRole('main', { name: 'Canvas' }).getByRole('button', { name, exact: true });
}
