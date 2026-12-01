import { isPlainObject } from '@openstudio/core/project-format/fields';
import { isChartId } from './chart-id';

export interface ChartEvent {
  id: string;
  revision: number;
}

export const HEARTBEAT = ': ping\n\n';

export function formatChartEvent(event: ChartEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

function chartEvent(data: string): ChartEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  if (
    !isPlainObject(value) ||
    typeof value.id !== 'string' ||
    !isChartId(value.id) ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1
  )
    return null;
  return { id: value.id, revision: value.revision };
}

/** Reads SSE frames without depending on a browser or a network implementation. */
export async function readChartEvents(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: ChartEvent) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      pending += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let boundary = /\r\n\r\n|\n\n|\r\r/.exec(pending);
      while (boundary) {
        const frame = pending.slice(0, boundary.index);
        pending = pending.slice(boundary.index + boundary[0].length);
        const data = frame
          .split(/\r\n|\n|\r/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /, ''))
          .join('\n');
        if (data) {
          const event = chartEvent(data);
          if (event) {
            try {
              onEvent(event);
            } catch (error) {
              await reader.cancel(error);
              throw error;
            }
          }
        }
        boundary = /\r\n\r\n|\n\n|\r\r/.exec(pending);
      }
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}
