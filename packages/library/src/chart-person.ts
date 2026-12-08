/** A chart's member attribution, resolved from the current account. */
import { isPlainObject } from '@openstudio/core/project-format/fields';

export interface ChartPerson {
  id: string;
  /** Null when the member has been removed. */
  name: string | null;
}

/** Checks member attribution received over the wire. */
export function isChartPerson(value: unknown): value is ChartPerson {
  return (
    isPlainObject(value) &&
    typeof value.id === 'string' &&
    (value.name === null || typeof value.name === 'string')
  );
}
