/** Project scope, personal examples and shared library permissions. */
import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import type { AccountProfile } from '../accounts/api';
import type { LibraryPlace } from './query';

/** Examples belong to the member who opened the sample. Trash stays workspace-wide. */
export function visibleCharts(charts: ChartMeta[], server: boolean, me?: AccountProfile) {
  if (!server) return charts;
  return charts.filter(
    (c) =>
      c.projectId !== EXAMPLES_ID ||
      c.deletedAt !== undefined ||
      Boolean(me && c.createdBy?.id === me.id),
  );
}

function pageTitle(place: LibraryPlace, project?: LibraryProject) {
  if (typeof place === 'object') return project?.name ?? 'Project';
  return { all: 'All charts', mine: 'Created by me', trash: 'Trash', examples: 'Examples' }[place];
}

/** Resolve the current project and eligible actions from the same chart snapshot as the rail. */
export function libraryPlace(
  place: LibraryPlace,
  charts: ChartMeta[] | null,
  projects: LibraryProject[],
  server: boolean,
  me?: AccountProfile,
) {
  const all = visibleCharts(charts ?? [], server, me);
  const live = all.filter((c) => c.deletedAt === undefined);
  const trash = all.filter((c) => c.deletedAt !== undefined);
  const examples = live.filter((c) => c.projectId === EXAMPLES_ID);
  const first = charts !== null && place === 'all' && live.length === examples.length;
  const current =
    typeof place === 'object' ? projects.find((p) => p.id === place.projectId) : undefined;
  const title = pageTitle(place, current);
  const scope = live.filter((c) => current && c.projectId === current.id);
  const canPurge = !server || me?.role === 'admin';
  const canManage = canPurge || Boolean(me && me.id === current?.createdBy?.id);
  return { all, live, trash, examples, first, current, title, scope, canPurge, canManage };
}
