/**
 * Routes every way the library trashes charts through the delete guard: a row's Delete chart, a
 * selection's Delete, Clear examples, and deleting a project together with its charts.
 */
import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import type { BatchAction } from '../../charts/bulk-actions';
import type { useBatch } from '../useBatch';
import type { useLibraryActions } from '../useLibraryActions';
import type { ProjectActions } from '../useProjectActions';
import type { DeleteGuard } from './useDeleteGuard';

interface Deleters {
  actions: ReturnType<typeof useLibraryActions>;
  batch: ReturnType<typeof useBatch>;
  controls: ProjectActions;
}

/** The same actions, batch and project controls, with every deletion checked first. */
export function guardedDeletes(
  guard: DeleteGuard['guard'],
  charts: readonly ChartMeta[],
  { actions, batch, controls }: Deleters,
): Deleters {
  const act = async (selected: readonly ChartMeta[], action: BatchAction) => {
    if (action.kind !== 'delete') return batch.act(selected, action);
    await guard(selected, () => batch.act(selected, action));
  };
  const removeProject = async (project: LibraryProject, trash: boolean) => {
    if (!trash) return controls.remove(project, trash);
    const members = charts.filter((c) => c.projectId === project.id && c.deletedAt === undefined);
    // A held deletion closes the project dialog, so only one dialog is open at a time.
    if (!(await guard(members, () => controls.remove(project, trash)))) controls.show(undefined);
  };
  return {
    actions: {
      ...actions,
      remove: async (meta) => void (await guard([meta], () => actions.remove(meta))),
    },
    batch: { ...batch, act },
    controls: { ...controls, remove: removeProject },
  };
}
