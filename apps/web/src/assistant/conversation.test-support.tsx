/** Shared helpers for the assistant conversation browser tests: the held reply stream and the connected panel. */

import type { StudioProject } from '@openstudio/core/project';
import { expect } from 'vitest';
import { MODEL_BASE, type ModelAnswer, stubCustomModel } from '../test/network/models';
import { renderStudio } from '../test/studio';

export const encoder = new TextEncoder();

export function held() {
  let writer: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      writer = controller;
    },
  });
  return {
    response: () => new Response(stream, { headers: { 'content-type': 'text/event-stream' } }),
    text: (text: string) =>
      writer.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text }, finish_reason: null }] })}\n\n`,
        ),
      ),
    end: () => {
      writer.enqueue(
        encoder.encode(
          'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
        ),
      );
      writer.close();
    },
  };
}

export async function connected(
  responses: ModelAnswer[],
  project?: StudioProject,
  charts?: StudioProject[],
) {
  stubCustomModel(responses);
  const studio = await renderStudio({ project, charts, viewport: { width: 1440, height: 900 } });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Base URL', exact: true }).fill(MODEL_BASE);
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  return { ...studio, request, log: studio.getByRole('log') };
}
