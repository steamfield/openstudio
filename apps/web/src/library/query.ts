/** Metadata search and filtering shared by the library and quick switcher. */
import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';

export type LibraryPlace = 'all' | 'mine' | 'examples' | 'trash' | { projectId: string };
export type LibrarySort = 'edited' | 'created' | 'title' | 'best' | 'deleted';
export type EditedPeriod =
  'today' | 'week' | 'month' | 'year' | 'older' | { from: string; to: string };
export interface LibraryQuery {
  place: LibraryPlace;
  now: number;
  memberId?: string;
  search?: string;
  sort?: LibrarySort;
  includeArchived?: boolean;
  projectId?: string | null;
  typeLabel?: string;
  status?: 'draft' | 'waiting';
  edited?: EditedPeriod;
  themeId?: string;
  personId?: string;
}
export interface LibraryMatch {
  chart: ChartMeta;
  match?: {
    field: 'Title' | 'Description' | 'Notes' | 'Source' | 'Byline' | 'Column' | 'Project';
    text: string;
  };
}
export function queryLibrary(
  _charts: readonly ChartMeta[],
  _projects: readonly LibraryProject[],
  _query: LibraryQuery,
): LibraryMatch[] {
  throw new Error('not implemented');
}
