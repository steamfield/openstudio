/**
 * Reads `projects.json`, the filing a backup archive carries beside its chart files (the
 * projects, and which project each chart entry in the same archive belongs to), and restores it
 * into a library as new projects. `backup.ts` writes it.
 */

import { isPlainObject } from '@openstudio/core/project-format/fields';
import { ForbiddenError, StoreFullError, StoreUnavailableError } from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import { EXAMPLES_ID, type LibraryProject, ProjectError } from '@openstudio/library/projects';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { actOnCharts } from './bulk-actions';
import { createLibraryProject, updateLibraryProject } from './project-actions';

/** The archive entry name of the filing file, at the root of every archive that has filing. */
export const PROJECTS_ENTRY = 'projects.json';

/** The `format` marker and version every `projects.json` carries. */
export const PROJECTS_FORMAT = { format: 'openstudio-projects', version: 1 } as const;

/** The parts of a project a backup carries. Creator and creation time are never restored. */
export interface ArchivedProject {
  id: string;
  name: string;
  note: string;
  archived: boolean;
}

/** One archive's filing: its projects, and each chart entry's project id or the examples group. */
export interface ProjectsFile {
  projects: ArchivedProject[];
  assignments: Record<string, string>;
}

/** A `projects.json` entry that cannot be read as filing. */
export class ProjectsFileError extends Error {
  override name = 'ProjectsFileError';
}

/** The fields of `project` that a backup carries. */
export function archivedProject({ id, name, note, archived }: LibraryProject): ArchivedProject {
  return { id, name, note, archived };
}

function readProject(value: unknown): ArchivedProject {
  if (
    !isPlainObject(value) ||
    typeof value.id !== 'string' ||
    !value.id ||
    value.id === EXAMPLES_ID ||
    typeof value.name !== 'string' ||
    typeof value.note !== 'string' ||
    typeof value.archived !== 'boolean'
  )
    throw new ProjectsFileError('A project in it is missing its id, name, note or archive state.');
  return { id: value.id, name: value.name, note: value.note, archived: value.archived };
}

function readAssignments(value: unknown, projectIds: Set<string>): Record<string, string> {
  if (!isPlainObject(value)) throw new ProjectsFileError('Its chart assignments are missing.');
  const assignments: Record<string, string> = Object.create(null);
  for (const [entry, projectId] of Object.entries(value)) {
    if (typeof projectId !== 'string' || (projectId !== EXAMPLES_ID && !projectIds.has(projectId)))
      throw new ProjectsFileError(`${entry} is assigned to a project the file does not list.`);
    assignments[entry] = projectId;
  }
  return assignments;
}

function readJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (cause) {
    throw new ProjectsFileError('It is not valid JSON text.', { cause });
  }
}

/**
 * Reads one archive's `projects.json`. The whole file is refused when any part of it is
 * malformed, so a chart is never filed by a half-read file.
 * @throws {ProjectsFileError} When the bytes are not filing this version of OpenStudio can read.
 */
export function parseProjectsFile(bytes: Uint8Array): ProjectsFile {
  const file = readJson(bytes);
  if (!isPlainObject(file) || file.format !== PROJECTS_FORMAT.format)
    throw new ProjectsFileError('It is not an OpenStudio projects file.');
  if (file.version !== PROJECTS_FORMAT.version)
    throw new ProjectsFileError('It was saved by a different version of OpenStudio.');
  if (!Array.isArray(file.projects)) throw new ProjectsFileError('Its project list is missing.');
  const projects = file.projects.map(readProject);
  const projectIds = new Set(projects.map(({ id }) => id));
  if (projectIds.size !== projects.length)
    throw new ProjectsFileError('It lists the same project more than once.');
  return { projects, assignments: readAssignments(file.assignments, projectIds) };
}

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
      const moved = await actOnCharts(store, location, charts, { kind: 'move', projectId });
      return moved.failed.map((id) => ({ name: entryOf.get(id) ?? id, reason: UNFILED }));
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
