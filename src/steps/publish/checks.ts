import type { DesignDiagnostic } from '@opendata-ai/openchart-core';

/** The reader-facing sentence for a chart check. @throws Never. */
export function checkMessage(item: DesignDiagnostic): string {
  if (item.code !== 'data.outside-domain') return item.message;
  const count = /^(\d+)\b/.exec(item.message)?.[1];
  const axis = /^\/encoding\/(x|y)\//.exec(item.path)?.[1].toUpperCase();
  if (!count || !axis) return item.message;
  return `${count} ${Number(count) === 1 ? 'point falls' : 'points fall'} outside the ${axis} axis.`;
}

/** What the Publish aside says about each check. Pure. */

/**
 * A check's context line: "Needs context" for an uncheckable check, else its
 * severity, then its origin and "At <width> px", joined by " · ", such as
 * "warning · author · At 768 px".
 * @throws Never.
 */
export function checkContext(item: DesignDiagnostic): string {
  if (item.code === 'data.outside-domain') return `Data · At ${item.viewport.width} px`;
  const lead = item.status === 'uncheckable' ? 'Needs context' : item.severity;
  return [lead, item.origin, `At ${item.viewport.width} px`].join(' · ');
}
