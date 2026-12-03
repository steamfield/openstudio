/** How the public-data screens show when OpenData last updated a dataset. */

/**
 * The update date as "Jun 4, 2026", or the value as sent when it is not a date. A date-only ISO
 * string is midnight UTC, so formatting in UTC keeps it on the same day everywhere.
 */
export function updatedDate(lastUpdated: string): string {
  const date = new Date(lastUpdated);
  return Number.isNaN(date.getTime())
    ? lastUpdated
    : date.toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
}
