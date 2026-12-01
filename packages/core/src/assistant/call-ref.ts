/** Projects a successful assistant call onto the chart part named by its inputs. */
import { CHROME_KEYS, type ChartRef, isChartRef, parseRef } from '../chart-ref';
import type { OperationCall } from '../operations/types';
import type { StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import { chartOf } from '../spec-kind';

function inputRef(value: unknown): ChartRef | undefined {
  if (isChartRef(value)) return value;
  if (typeof value !== 'string') return undefined;
  try {
    return parseRef(value);
  } catch (cause) {
    // A malformed optional reference has no inspector target. The operation owns validation.
    if (cause instanceof Error) return undefined;
    throw cause;
  }
}

/**
 * Returns the named part, or undefined when the inputs name no valid chart part.
 * @param project - The project after the successful operation, including newly added annotations.
 */
export function callRef(call: OperationCall, project: StudioProject): ChartRef | undefined {
  const input = call.input;
  if (!isPlainObject(input)) return undefined;
  const explicit = inputRef(input.ref);
  if (explicit) return explicit;
  const area = call.name.split('.')[0];
  if (input.axis === 'x' || input.axis === 'y') return { kind: 'axis', axis: input.axis };
  if (typeof input.series === 'string') return { kind: 'series', name: input.series };
  if (area === 'annotation') {
    const id =
      typeof input.id === 'string'
        ? input.id
        : isPlainObject(input.draft)
          ? chartOf(project.spec)?.annotations?.at(-1)?.id
          : undefined;
    return id ? { kind: 'annotation', id } : undefined;
  }
  if (area === 'table' || area === 'tableColumn') {
    const field = typeof input.field === 'string' ? input.field : input.column;
    return typeof field === 'string' && field ? { kind: 'column', field } : undefined;
  }
  if (area === 'legend') return { kind: 'legend' };
  const key = CHROME_KEYS.find(
    (key) =>
      input.key === key ||
      (key === 'title' && typeof input.title === 'string') ||
      (key === 'source' && area === 'text' && typeof input.href === 'string'),
  );
  return key ? { kind: 'chrome', key } : undefined;
}
