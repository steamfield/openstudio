/** The one chart id rule the editor's routes, the local server and the stores share (RFC 16). */

/** Letters, digits and hyphens, 1 to 64 characters: safe as a URL segment and a file name. */
export const CHART_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

export function isChartId(id: string | undefined): id is string {
  return id !== undefined && CHART_ID_PATTERN.test(id);
}
