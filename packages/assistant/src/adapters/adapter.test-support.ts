import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import type { Recording } from '../../test/sse';
import type { ModelClient, TurnEvent, TurnRequest } from '../model-client';

/**
 * Compares a turn's events with the expected ones: the non-usage events in order, the usage events
 * apart from them, and that the turn ends with `done`.
 */
export function expectTurn(events: TurnEvent[]) {
  return {
    toEqual(expected: unknown[]) {
      expect(events.filter((event) => event.type !== 'usage')).toEqual(
        expected.filter(
          (event) =>
            !(
              typeof event === 'object' &&
              event !== null &&
              'type' in event &&
              event.type === 'usage'
            ),
        ),
      );
      expect(events.filter((event) => event.type === 'usage')).toEqual(
        expected.filter(
          (event) =>
            typeof event === 'object' &&
            event !== null &&
            'type' in event &&
            event.type === 'usage',
        ),
      );
      expect(events.at(-1)).toMatchObject({ type: 'done' });
    },
  };
}

export const signal = () => new AbortController().signal;

export async function collectTurn(
  client: ModelClient,
  request: TurnRequest,
  signal: AbortSignal,
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(request, signal)) events.push(event);
  return events;
}

export function loadRecording(path: string): Recording {
  return JSON.parse(
    readFileSync(new URL(`../../test/recordings/${path}`, import.meta.url), 'utf8'),
  );
}

/** Stream text without recorded chunk boundaries. */
export function recordedStreamText(path: string): string {
  return loadRecording(path)
    .exchanges[0].events.map((event) => event.frame)
    .join('');
}

/** MSW cannot preserve a body-reader TypeError after headers; provide this response at fetch. */
export function droppedStream(firstChunk: string, cause: TypeError): Response {
  let reads = 0;
  return new Response(
    new ReadableStream({
      pull(controller) {
        if (reads++ === 0) controller.enqueue(new TextEncoder().encode(firstChunk));
        else controller.error(cause);
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );
}
