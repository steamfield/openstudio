/** The shared editor link, before an optional editor step. */
export function chartPath(id: string): string {
  return `#/chart/${encodeURIComponent(id)}`;
}
