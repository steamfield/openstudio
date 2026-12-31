/**
 * Metadata search and filtering shared by the library and quick switcher. It takes chart rows
 * and projects as plain data and returns the matching rows in display order, so a caller can
 * run it on every keystroke without opening a chart body.
 */
import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { type EditedBounds, editedBounds } from './library-dates';

/** The list the library shows: every active chart, the member's own, a project, Examples or Trash. */
export type LibraryPlace = 'all' | 'mine' | 'examples' | 'trash' | { projectId: string };
/** `best` ranks search hits and `deleted` orders Trash; where one does not apply the view's default sort is used. */
export type LibrarySort =
  'edited' | 'created' | 'title' | 'project' | 'status' | 'best' | 'deleted';
/** A past period ending now, charts older than 30 days, or an inclusive range of local dates. */
export type EditedPeriod =
  'today' | 'week' | 'month' | 'year' | 'older' | { from: string; to: string };
/** One library view. Every filter that is set must hold for a chart to appear. */
export interface LibraryQuery {
  place: LibraryPlace;
  /** Milliseconds since the epoch; the library passes its clock so results do not drift. */
  now: number;
  /** The signed-in member, for the `mine` place. Without one, `mine` is empty. */
  memberId?: string;
  /** Trimmed and matched without regard to case; blank matches every chart. */
  search?: string;
  /** Defaults to `best` while searching, `deleted` in Trash and `edited` otherwise. */
  sort?: LibrarySort;
  /** Flips the primary column only. Ties still show the latest edit first. */
  reverse?: boolean;
  /** Shows charts in archived projects in `all` and `mine`; a project's own page always does. */
  includeArchived?: boolean;
  /** A project id, or null for charts in no project. */
  projectId?: string | null;
  typeLabel?: string;
  /** A draft is a readable chart with data; unreadable charts have no status. */
  status?: 'draft' | 'waiting';
  edited?: EditedPeriod;
}
/** A chart that matched, with the field that matched when the query searched. */
export interface LibraryMatch {
  chart: ChartMeta;
  match?: {
    field: 'Title' | 'Description' | 'Notes' | 'Source' | 'Byline' | 'Column' | 'Project';
    /** The whole field text, for a caption such as "Column: enrollment_rate". */
    text: string;
  };
}

type Match = NonNullable<LibraryMatch['match']>;
interface Hit {
  match: Match;
  /** Lower ranks first: title prefix, title elsewhere, other field prefix, other field elsewhere. */
  rank: number;
}
interface Row {
  chart: ChartMeta;
  hit?: Hit;
}

/** Whether the chart belongs in the place before any filter applies. */
function inPlace(chart: ChartMeta, query: LibraryQuery, archived: ReadonlySet<string>): boolean {
  const { place, memberId, includeArchived } = query;
  if (place === 'trash') return chart.deletedAt !== undefined;
  if (chart.deletedAt !== undefined) return false;
  if (place === 'examples') return chart.projectId === EXAMPLES_ID;
  if (typeof place === 'object') return chart.projectId === place.projectId;
  if (chart.projectId === EXAMPLES_ID) return false;
  if (place === 'mine' && (memberId === undefined || chart.createdBy?.id !== memberId))
    return false;
  return (
    includeArchived === true || chart.projectId === undefined || !archived.has(chart.projectId)
  );
}

/** Whether a readable chart has the requested status. Damaged and newer charts have none. */
function hasStatus(chart: ChartMeta, status: 'draft' | 'waiting'): boolean {
  if (chart.status !== 'ok') return false;
  return (status === 'waiting') === (chart.pendingData === true);
}

/** Whether the chart satisfies every filter the query sets. */
function passesFilters(chart: ChartMeta, query: LibraryQuery, edited?: EditedBounds): boolean {
  const { projectId, typeLabel, status } = query;
  if (projectId !== undefined && (chart.projectId ?? null) !== projectId) return false;
  if (typeLabel !== undefined && chart.typeLabel !== typeLabel) return false;
  if (status !== undefined && !hasStatus(chart, status)) return false;
  return !edited || (chart.updatedAt >= edited.from && chart.updatedAt <= edited.to);
}

/** Every searchable text on the chart, in the order the caption prefers on equal rank. */
function searchableTexts(chart: ChartMeta, projectName: string | undefined): Match[] {
  const fields = chart.search;
  const texts: Match[] = [
    { field: 'Title', text: chart.title },
    { field: 'Description', text: fields?.description ?? '' },
    { field: 'Notes', text: fields?.notes ?? '' },
    { field: 'Source', text: fields?.source ?? '' },
    { field: 'Byline', text: fields?.byline ?? '' },
    ...(fields?.columns ?? []).map((text): Match => ({ field: 'Column', text })),
    { field: 'Project', text: projectName ?? '' },
  ];
  return texts.filter(({ text }) => text !== '');
}

/** The best hit for `needle`, or undefined when no searchable text contains it. */
function bestHit(
  chart: ChartMeta,
  projectName: string | undefined,
  needle: string,
): Hit | undefined {
  let best: Hit | undefined;
  for (const match of searchableTexts(chart, projectName)) {
    const position = match.text.toLowerCase().indexOf(needle);
    if (position < 0) continue;
    const rank = (match.field === 'Title' ? 0 : 2) + (position === 0 ? 0 : 1);
    if (!best || rank < best.rank) best = { match, rank };
  }
  return best;
}

/** The sort asked for when it applies to this view, otherwise the view's default. */
export function effectiveSort(query: LibraryQuery): LibrarySort {
  const { sort, place } = query;
  const searching = Boolean(query.search?.trim());
  const applies =
    sort === 'best' ? searching : sort === 'deleted' ? place === 'trash' : sort !== undefined;
  if (sort && applies) return sort;
  return place === 'trash' ? 'deleted' : searching ? 'best' : 'edited';
}

interface DisplayLabels {
  title: (chart: ChartMeta) => string;
  statusUnknown?: boolean;
}

/** The project name shown and sorted in the library, including missing folders. */
export function projectLabel(chart: ChartMeta, names: ReadonlyMap<string, string>): string {
  return chart.projectId ? (names.get(chart.projectId) ?? 'Unknown project') : 'No project';
}

/** The Status column before the accounts library checks for a public copy. */
export function chartStatus(chart: ChartMeta, statusUnknown = false) {
  if (chart.status !== 'ok') return chart.status === 'newer' ? 'Newer version' : 'Damaged';
  if (chart.pendingData) return 'Waiting for data';
  return statusUnknown ? 'Status unknown' : 'Draft';
}

/** Orders rows by the sort's own key, then latest edit, then id so the order never shuffles. */
function comparator(query: LibraryQuery, names: Map<string, string>, labels?: DisplayLabels) {
  const sort = effectiveSort(query);
  const direction = query.reverse ? -1 : 1;
  const title = (chart: ChartMeta) => labels?.title(chart) ?? chart.title;
  const status = (chart: ChartMeta) => chartStatus(chart, labels?.statusUnknown);
  const primary: Record<LibrarySort, (a: Row, b: Row) => number> = {
    edited: (a, b) => b.chart.updatedAt - a.chart.updatedAt,
    created: (a, b) => b.chart.createdAt - a.chart.createdAt,
    title: (a, b) => title(a.chart).localeCompare(title(b.chart), 'en'),
    project: (a, b) =>
      projectLabel(a.chart, names).localeCompare(projectLabel(b.chart, names), 'en'),
    status: (a, b) => status(a.chart).localeCompare(status(b.chart), 'en'),
    deleted: (a, b) => (b.chart.deletedAt ?? 0) - (a.chart.deletedAt ?? 0),
    best: (a, b) => (a.hit?.rank ?? 0) - (b.hit?.rank ?? 0),
  };
  return (a: Row, b: Row) =>
    direction * primary[sort](a, b) ||
    b.chart.updatedAt - a.chart.updatedAt ||
    (a.chart.id < b.chart.id ? -1 : a.chart.id > b.chart.id ? 1 : 0);
}

/**
 * The charts a library view shows, in order, with the field that matched a search.
 * Reads metadata only and never changes its arguments. Rows saved before search fields existed
 * match on title and project name alone.
 * @throws {InvalidDateRangeError} When `edited` is a range with a date that does not exist.
 */
export function queryLibrary(
  charts: readonly ChartMeta[],
  projects: readonly LibraryProject[],
  query: LibraryQuery,
  labels?: DisplayLabels,
): LibraryMatch[] {
  const archived = new Set(projects.filter((p) => p.archived).map((p) => p.id));
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const edited = query.edited && editedBounds(query.edited, query.now);
  const needle = (query.search ?? '').trim().toLowerCase();
  const rows: Row[] = [];
  for (const chart of charts) {
    if (!inPlace(chart, query, archived) || !passesFilters(chart, query, edited)) continue;
    if (!needle) {
      rows.push({ chart });
      continue;
    }
    const hit = bestHit(chart, chart.projectId && names.get(chart.projectId), needle);
    if (hit) rows.push({ chart, hit });
  }
  names.set(EXAMPLES_ID, 'Examples');
  rows.sort(comparator(query, names, labels));
  return rows.map(({ chart, hit }) => (hit ? { chart, match: hit.match } : { chart }));
}
