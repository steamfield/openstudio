import { ChartNotFoundError } from '@openstudio/library/errors';
import { StaleVersionError } from '@openstudio/library/publishing';

/** A stale takedown needs a fresh read and a new decision, never an automatic retry. */
export function takedownChange(cause: unknown): string | null {
  if (cause instanceof StaleVersionError) return reviewVersion(cause.version);
  if (cause instanceof ChartNotFoundError) return 'This chart was already unpublished.';
  return null;
}

/** The live edition needs a separate confirmation, even if a previous edition disappeared. */
export function reviewVersion(version: number) {
  return `Version ${version} was published elsewhere. Review it before unpublishing.`;
}
