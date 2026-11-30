import type { DesignDiagnostic } from '@opendata-ai/openchart-core';

/** The reader-facing sentence for a chart check. @throws Never. */
export function checkMessage(item: DesignDiagnostic): string {
  return item.message;
}

/** What the Publish aside says about each check. Pure. */

/**
 * A check's context line: "Needs context" for an uncheckable check, else its
 * severity, then its origin and "At <width> px", joined by " · ", such as
 * "warning · author · At 768 px".
 */
export function checkContext(item: DesignDiagnostic): string {
  const lead = item.status === 'uncheckable' ? 'Needs context' : item.severity;
  return [lead, item.origin, `At ${item.viewport.width} px`].join(' · ');
}
