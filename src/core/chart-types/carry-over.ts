/** Settings transfer between chart types. */
import type { SupportedSpec } from '../spec-kind';

/**
 * Returns the new spec; phase 4 fills in compatible settings from the previous chart.
 * @throws Never.
 */
export function carryOver(_previous: SupportedSpec, next: SupportedSpec): SupportedSpec {
  return next;
}
