/**
 * Remembers, per server and member, which browser charts were copied into the account and at which
 * revision. The mark lives in this browser's local storage and never changes the chart itself, so a
 * chart edited after its copy shows Move to my account again.
 */

/** Browser chart id to the revision that was copied. */
export type MovedMarks = Readonly<Record<string, number>>;

function markKey(host: string, memberId: string): string {
  return `openstudio:moved:${host}:${memberId}`;
}

function parsedMarks(text: string | null): MovedMarks {
  if (!text) return {};
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, number] => Number.isInteger(entry[1])),
  );
}

/** The charts this member has copied from this browser to `host`; none when storage is unreadable. */
export function readMovedMarks(host: string, memberId: string): MovedMarks {
  try {
    return parsedMarks(localStorage.getItem(markKey(host, memberId)));
  } catch (cause) {
    console.warn('This browser could not read which charts were moved.', cause);
    return {};
  }
}

/**
 * Records that `chartId` at `revision` was copied, and returns the marks to show. When storage
 * refuses the write, the mark lasts only for this page.
 */
export function addMovedMark(
  host: string,
  memberId: string,
  marks: MovedMarks,
  chartId: string,
  revision: number,
): MovedMarks {
  const next = { ...marks, [chartId]: revision };
  try {
    localStorage.setItem(markKey(host, memberId), JSON.stringify(next));
  } catch (cause) {
    console.warn('This browser could not remember the moved chart.', cause);
  }
  return next;
}
