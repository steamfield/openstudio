/**
 * Filing a chart an agent just saved: resolving a named destination before the save and moving
 * the new chart into it afterwards. Filing goes through the project catalogue only, never the body.
 */
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { EXAMPLES_ID, type LibraryProject, ProjectError } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { agentInput, thrownFailure } from './results';
import type { ToolContext } from './run';

/** The model-facing description of the optional destination on tools that save a new chart. */
export const PROJECT_NAME_DESCRIPTION =
  'The exact name of an existing, unarchived project from list_projects to file the new chart in. Omit to leave it unfiled.';

/**
 * The active project whose name matches exactly, ignoring case and surrounding spaces, as project
 * names are unique that way. Nothing is created and no near match is chosen.
 * @throws {ProjectError} When no project has that name or the project is archived.
 */
export async function resolveDestination(
  context: ToolContext,
  name: string,
): Promise<LibraryProject> {
  const wanted = name.trim().toLowerCase();
  const project = (await context.store.projects.list()).find(
    (candidate) => candidate.name.toLowerCase() === wanted,
  );
  if (!project)
    throw new ProjectError(
      `No project is named "${agentInput(name)}", so nothing was saved. Call list_projects for the names, or create_project to make it first.`,
    );
  if (project.archived)
    throw new ProjectError(
      `Project "${project.name}" is archived, so nothing was saved. Unarchive it with update_project, or choose another project.`,
    );
  return project;
}

/**
 * The destination a create call names in its `project` argument, or undefined when it names none.
 * @throws {ProjectError} When the named project is missing or archived.
 */
export async function requestedDestination(
  context: ToolContext,
  args: unknown,
): Promise<LibraryProject | undefined> {
  if (!isPlainObject(args) || typeof args.project !== 'string') return undefined;
  return resolveDestination(context, args.project);
}

/**
 * Move a chart saved moments ago into its destination, and say what happened in one line. The
 * chart stays saved either way, so a failure names its id and how to file it by hand; unexpected
 * causes are logged once and described with the fixed sentence.
 */
export async function fileSavedChart(
  context: ToolContext,
  chartId: string,
  project: LibraryProject,
): Promise<string> {
  try {
    await context.store.projects.move(chartId, project.id);
    return `Filed in project "${project.name}".`;
  } catch (error) {
    const reason = refusalText(error, context);
    return `Chart ${chartId} was saved but not filed in project "${project.name}": ${reason} File it with move_charts.`;
  }
}

/** The refusal sentence a thrown error would give the agent, logging an unexpected cause once. */
export function refusalText(error: unknown, context: ToolContext): string {
  return thrownFailure(error, context.logger)
    .content.map((block) => (block.type === 'text' ? block.text : ''))
    .join('');
}

/** How a chart listing names a chart's filing, or an empty string when it is unfiled. */
export function filingLabel(
  meta: Pick<ChartMeta, 'projectId'>,
  projects: ReadonlyMap<string, LibraryProject>,
): string {
  if (meta.projectId === undefined) return '';
  if (meta.projectId === EXAMPLES_ID) return '  in Examples';
  const project = projects.get(meta.projectId);
  if (!project) return '';
  return `  in project "${project.name}"${project.archived ? ' (archived)' : ''}`;
}
