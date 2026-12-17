/** Finds library charts that share a title and gives each a short id that tells them apart. */

/** The fewest id characters the library shows to tell charts apart. */
export const SHORT_ID_LENGTH = 6;

/** What the collision check needs from a chart. */
export interface TitledChart {
  id: string;
  title: string;
}

/** Titles that differ only in spacing look the same in a row, so they count as one title. */
function displayedTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ');
}

function sharedPrefixLength(first: string, second: string): number {
  let length = 0;
  while (length < first.length && first[length] === second[length]) length += 1;
  return length;
}

/**
 * Each id's shortest prefix of at least {@link SHORT_ID_LENGTH} characters that no other id in
 * `group` starts with, so no label is a prefix of another.
 */
function shortIds(group: readonly string[]): [string, string][] {
  return group.map((id) => {
    const longestShared = Math.max(
      0,
      ...group.filter((other) => other !== id).map((other) => sharedPrefixLength(id, other)),
    );
    return [id, id.slice(0, Math.max(SHORT_ID_LENGTH, longestShared + 1))];
  });
}

/**
 * Maps the id of every chart whose title another chart also shows to a short id that is unique
 * among those charts. Charts with a title of their own are left out.
 */
export function collidingTitleIds(charts: readonly TitledChart[]): ReadonlyMap<string, string> {
  const byTitle = new Map<string, string[]>();
  for (const { id, title } of charts) {
    const key = displayedTitle(title);
    byTitle.set(key, [...(byTitle.get(key) ?? []), id]);
  }
  return new Map(
    [...byTitle.values()].filter((group) => group.length > 1).flatMap((group) => shortIds(group)),
  );
}

/** The chart's title with its short id when it needs one, as its link and actions name it. */
export function distinctTitle(title: string, shortId: string | undefined): string {
  return shortId ? `${title} · ID ${shortId}` : title;
}
