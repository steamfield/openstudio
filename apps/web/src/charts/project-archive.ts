/**
 * The format of `projects.json`, the filing a backup archive carries beside its chart files (the
 * projects, and which project each chart entry in the same archive belongs to). `backup.ts`
 * writes it and `filing-restore.ts` restores it.
 */

import { isPlainObject } from '@openstudio/core/project-format/fields';
import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';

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
