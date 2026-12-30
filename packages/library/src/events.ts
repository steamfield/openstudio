import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { isChartId } from './chart-id';
import { type ChartPerson, isChartPerson } from './chart-person';

export type ChartEvent =
  | { type: 'projects'; id?: never }
  | { type: 'folderSettings'; id?: never }
  | {
      type?: 'changed';
      id: string;
      revision: number;
      change?: { by: string; changes: ReplyChange[] };
      editor?: ChartPerson;
    }
  | { type: 'open'; id: string; tab: string };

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
  if (!isPlainObject(value)) return null;
  if (value.type === 'projects' || value.type === 'folderSettings') return { type: value.type };
  if (typeof value.id !== 'string' || !isChartId(value.id)) return null;
  if (value.type === 'open')
    return typeof value.tab === 'string' ? { type: 'open', id: value.id, tab: value.tab } : null;
  if (
    (value.type !== undefined && value.type !== 'changed') ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1
  )
    return null;
  const change = value.change;
  if (change !== undefined && !isChange(change)) return null;
  const editor = value.editor;
  if (editor !== undefined && !isChartPerson(editor)) return null;
  return {
    ...(value.type === 'changed' ? { type: value.type } : {}),
    id: value.id,
    revision: value.revision,
    ...(editor === undefined ? {} : { editor }),
    ...(change === undefined ? {} : { change: { by: change.by, changes: change.changes } }),
  };
}

function isChange(value: unknown): value is { by: string; changes: ReplyChange[] } {
  return (
    isPlainObject(value) &&
    typeof value.by === 'string' &&
    Array.isArray(value.changes) &&
    value.changes.every(isReplyChange)
  );
}

function isReplyChange(value: unknown): value is ReplyChange {
  return (
    isPlainObject(value) &&
    typeof value.label === 'string' &&
    typeof value.operation === 'string' &&
    /^[^.\s]+\.[^.\s]+$/.test(value.operation) &&
    (value.ref === undefined || typeof value.ref === 'string') &&
    (value.notice === undefined || typeof value.notice === 'string')
  );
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
