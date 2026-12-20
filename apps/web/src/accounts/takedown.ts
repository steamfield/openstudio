import { ChartNotFoundError } from '@openstudio/library/errors';
import { StaleVersionError } from '@openstudio/library/publishing';

/** A stale takedown needs a fresh read and a new decision, never an automatic retry. */
export function takedownChange(cause: unknown): string | null {
  if (cause instanceof StaleVersionError)
    return `Version ${cause.version} was published elsewhere. Review it before unpublishing.`;
  if (cause instanceof ChartNotFoundError) return 'This chart was already unpublished.';
  return null;
}
