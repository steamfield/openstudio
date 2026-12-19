/** Restores a backup archive's `projects.json` into a library as new projects. */

import { ForbiddenError, StoreFullError, StoreUnavailableError } from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import { EXAMPLES_ID, ProjectError } from '@openstudio/library/projects';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { moveCharts } from './batch-writes';
import { libraryFailureDetail } from './library-failure';
import { createLibraryProject, updateLibraryProject } from './project-actions';
import {
  type ArchivedProject,
  PROJECTS_ENTRY,
  type ProjectsFile,
  ProjectsFileError,
  parseProjectsFile,
} from './project-archive';

/** One chart entry or filing problem, in the shape import results report. */
interface FilingFailure {
  name: string;
  reason: string;
}

/** Restores archive filing as new projects over the course of one import. */
export interface FilingRestore {
  /**
   * Files the charts one archive created. `filing` is its `projects.json`, if it had one, and
   * `created` maps each entry name to the chart stored from it.
   * @throws Unexpected store and programming errors; refusals are returned as failures.
   */
  restore(
    filing: Uint8Array | undefined,
    created: ReadonlyMap<string, ChartMeta>,
  ): Promise<FilingFailure[]>;
  /**
   * Archives the restored projects that were archived in the backup, once every part is filed.
   * @throws Unexpected store and programming errors; refusals are returned as failures.
   */
  finish(): Promise<FilingFailure[]>;
}

const UNFILED = 'Imported without its project.';
const PROJECT_NAME_LIMIT = 120;

function isFilingRefusal(error: unknown): error is Error {
  return (
    error instanceof ProjectError ||
    error instanceof StoreFullError ||
    error instanceof StoreUnavailableError ||
    error instanceof ForbiddenError
  );
}

/** `name`, or `name (2)`, `name (3)` and on, whichever no project in `taken` uses yet. */
function availableName(name: string, taken: Set<string>): string {
  let candidate = name;
  for (let copy = 2; taken.has(candidate.trim().toLowerCase()); copy++) {
    const suffix = ` (${copy})`;
    candidate = `${name
      .trim()
      .slice(0, PROJECT_NAME_LIMIT - suffix.length)
      .trimEnd()}${suffix}`;
  }
  taken.add(candidate.trim().toLowerCase());
  return candidate;
}

/**
 * Starts restoring filing into `store` for one import. Each backed-up project becomes one new
 * project, shared by every part of a split backup, named apart from projects already there.
 * Ids, creators and creation times come from the store, never from the archive.
 */
export function createFilingRestore(store: ChartStore, location: StoreLocation): FilingRestore {
  const restoredIds = new Map<string, string>();
  const toArchive = new Map<string, ArchivedProject>();
  let taken: Set<string> | undefined;

  async function restoredId(project: ArchivedProject): Promise<string> {
    const existing = restoredIds.get(project.id);
    if (existing) return existing;
    taken ??= new Set((await store.projects.list()).map(({ name }) => name.trim().toLowerCase()));
    const name = availableName(project.name, taken);
    const created = await createLibraryProject(store, location, { name, note: project.note });
    restoredIds.set(project.id, created.id);
    if (project.archived) toArchive.set(created.id, project);
    return created.id;
  }

  async function fileCharts(
    charts: ChartMeta[],
    projectId: string,
    entryOf: ReadonlyMap<string, string>,
  ): Promise<FilingFailure[]> {
    try {
      const moved = await moveCharts(
        store,
        location,
        charts.map(({ id }) => id),
        projectId,
      );
      return moved.failures.map(({ id, cause }) => ({
        name: entryOf.get(id) ?? id,
        reason: `${UNFILED} ${libraryFailureDetail(cause, location)}`,
      }));
    } catch (error) {
      if (!isFilingRefusal(error)) throw error;
      return charts.map(({ id }) => ({
        name: entryOf.get(id) ?? id,
        reason: `${UNFILED} ${error.message}`,
      }));
    }
  }

  async function restoreFile(file: ProjectsFile, created: ReadonlyMap<string, ChartMeta>) {
    const failed: FilingFailure[] = [];
    const destinations = new Map<string, string>([[EXAMPLES_ID, EXAMPLES_ID]]);
    for (const project of file.projects) {
      try {
        destinations.set(project.id, await restoredId(project));
      } catch (error) {
        if (!isFilingRefusal(error)) throw error;
        failed.push({ name: PROJECTS_ENTRY, reason: `${project.name}: ${error.message}` });
      }
    }
    const groups = new Map<string, ChartMeta[]>();
    const entryOf = new Map<string, string>();
    for (const [entry, meta] of created) {
      const source = file.assignments[entry];
      if (source === undefined) continue;
      const destination = destinations.get(source);
      if (!destination) {
        failed.push({ name: entry, reason: UNFILED });
        continue;
      }
      entryOf.set(meta.id, entry);
      groups.set(destination, [...(groups.get(destination) ?? []), meta]);
    }
    for (const [projectId, charts] of groups)
      failed.push(...(await fileCharts(charts, projectId, entryOf)));
    return failed;
  }

  return {
    async restore(filing, created) {
      if (!filing) return [];
      let file: ProjectsFile;
      try {
        file = parseProjectsFile(filing);
      } catch (error) {
        if (!(error instanceof ProjectsFileError)) throw error;
        return [
          {
            name: PROJECTS_ENTRY,
            reason: `${error.message} Its charts were imported without projects.`,
          },
        ];
      }
      return restoreFile(file, created);
    },
    async finish() {
      const failed: FilingFailure[] = [];
      for (const [id, project] of toArchive) {
        try {
          await updateLibraryProject(store, location, id, { archived: true });
        } catch (error) {
          if (!isFilingRefusal(error)) throw error;
          failed.push({ name: PROJECTS_ENTRY, reason: `${project.name}: ${error.message}` });
        }
      }
      toArchive.clear();
      return failed;
    },
  };
}
