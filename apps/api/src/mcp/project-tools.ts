/**
 * The project tools: list, create, change and delete library projects, and move live charts
 * between them. Every change goes through the store's project catalogue, which supplies the
 * signed-in member in accounts mode, so chart bodies and edit history are never touched.
 */
import type { CallToolResult } from '@modelcontextprotocol/server';
import { isChartId } from '@openstudio/library/chart-id';
import { ChartNotFoundError } from '@openstudio/library/errors';
import { type LibraryProject, ProjectError, type ProjectPatch } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { refusalText } from './project-filing';
import { agentInput, textResult } from './results';
import type { ToolContext } from './run';

/** Reserve space for the page summary and next offset within a 6,000-character response. */
const PROJECT_PAGE_CHARS = 5900;

/** Arguments after the tool's strict schema has accepted them. */
type Args = Record<string, unknown>;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Charts filed in each project, from a listing of live charts, damaged and newer ones included. */
function liveCounts(charts: readonly ChartMeta[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const meta of charts)
    if (meta.projectId !== undefined)
      counts.set(meta.projectId, (counts.get(meta.projectId) ?? 0) + 1);
  return counts;
}

/** One project's listing line, then its note on the next line when it has one. */
function projectLine(project: LibraryProject, count: number): string {
  const line = `${project.id}  "${project.name}"  ${plural(count, 'chart')}${project.archived ? '  (archived)' : ''}`;
  return project.note ? `${line}\n  Note: ${project.note}` : line;
}

/**
 * The project a call names by id.
 * @throws {ProjectError} When no project has that id.
 */
async function projectById(context: ToolContext, id: string): Promise<LibraryProject> {
  const project = (await context.store.projects.list()).find((candidate) => candidate.id === id);
  if (!project)
    throw new ProjectError(
      `No project has the id ${agentInput(id)}. Call list_projects for the current ids.`,
    );
  return project;
}

/** Lists every project with its id, note, archive state and count of live charts. */
export async function listProjects(input: unknown, context: ToolContext): Promise<CallToolResult> {
  const [projects, charts] = await Promise.all([
    context.store.projects.list(),
    context.store.list(),
  ]);
  if (!projects.length) return textResult('No projects yet. Make one with create_project.');
  const counts = liveCounts(charts);
  const { offset = 0 } = input as { offset?: number };
  const lines: string[] = [];
  let size = 0;
  for (const project of projects.slice(offset)) {
    const line = projectLine(project, counts.get(project.id) ?? 0);
    if (size + line.length + 2 > PROJECT_PAGE_CHARS) break;
    lines.push(line);
    size += line.length + 2;
  }
  const next = offset + lines.length;
  return textResult(
    plural(projects.length, 'project'),
    ...lines,
    next < projects.length
      ? `${projects.length - next} more. Call list_projects with offset ${next}.`
      : '',
  );
}

/**
 * Creates an empty project.
 * @throws {ProjectError} When the name is empty, too long or taken, or the note is too long.
 */
export async function createProject(input: unknown, context: ToolContext): Promise<CallToolResult> {
  const { name, note } = input as Args;
  const project = await context.store.projects.create({
    name: name as string,
    ...(note === undefined ? {} : { note: note as string }),
  });
  return textResult(`Created project "${project.name}".`, `Project: ${project.id}`);
}

/**
 * Renames, re-notes, archives or unarchives a project; omitted fields stay as they are.
 * @throws {ProjectError} When the project is missing, nothing is supplied or a field is invalid.
 * @throws {ForbiddenError} In accounts mode, when the member neither created it nor is an admin.
 */
export async function updateProject(input: unknown, context: ToolContext): Promise<CallToolResult> {
  // Arguments arrive as parsed JSON, so an omitted field is absent rather than undefined.
  const { id, ...patch } = input as { id: string } & ProjectPatch;
  const project = await context.store.projects.update(id, patch);
  return textResult(
    `Updated project "${project.name}".`,
    projectLine(project, liveCounts(await context.store.list()).get(project.id) ?? 0),
  );
}

/**
 * Deletes a project and leaves its charts in the library, unfiled. The store's restore receipt is
 * for the editor's Undo in the same session and stays on the server.
 * @throws {ProjectError} When the project is missing.
 * @throws {ForbiddenError} In accounts mode, when the member neither created it nor is an admin.
 */
export async function deleteProject(input: unknown, context: ToolContext): Promise<CallToolResult> {
  const { id } = input as { id: string };
  const project = await projectById(context, id);
  const kept = liveCounts(await context.store.list()).get(project.id) ?? 0;
  await context.store.projects.remove(project.id);
  return textResult(
    `Deleted project "${project.name}". Its ${plural(kept, 'chart')} stayed in the library, now unfiled.`,
  );
}

/**
 * Checks that a chart can be moved: a well-formed id naming a chart that is not in the Trash.
 * @throws {ChartNotFoundError} When the chart is missing or deleted.
 */
async function requireLiveChart(context: ToolContext, id: string): Promise<void> {
  if (!isChartId(id)) throw new ChartNotFoundError(agentInput(id));
  const meta = await context.store.getMeta(id);
  if (!meta || meta.deletedAt !== undefined) throw new ChartNotFoundError(id);
}

/**
 * The destination a move names, checked before any chart moves.
 * @throws {ProjectError} When the project is missing or archived.
 */
async function moveDestination(
  context: ToolContext,
  projectId: string | null,
): Promise<LibraryProject | null> {
  if (projectId === null) return null;
  const project = await projectById(context, projectId);
  if (project.archived)
    throw new ProjectError(
      `Project "${project.name}" is archived. Unarchive it with update_project before moving charts into it.`,
    );
  return project;
}

/**
 * Moves each live chart into a project, or out of every project with null. Charts move one at a
 * time, so the result names each chart that did not move and why, after those that did.
 * @throws {ProjectError} When the destination is missing or archived; then nothing moves.
 */
export async function moveCharts(input: unknown, context: ToolContext): Promise<CallToolResult> {
  const { ids, projectId } = input as { ids: string[]; projectId: string | null };
  const destination = await moveDestination(context, projectId);
  const moved: string[] = [];
  const failed: string[] = [];
  for (const id of new Set(ids)) {
    try {
      await requireLiveChart(context, id);
      await context.store.projects.move(id, projectId);
      moved.push(id);
    } catch (error) {
      failed.push(`- ${agentInput(id)}: ${refusalText(error, context)}`);
    }
  }
  const where = destination ? `into project "${destination.name}"` : 'out of their projects';
  const summary = `Moved ${plural(moved.length, 'chart')} ${where}${moved.length ? `: ${moved.join(', ')}` : ''}.`;
  if (!failed.length) return textResult(summary);
  return {
    ...textResult(summary, `Not moved (${failed.length}):\n${failed.join('\n')}`),
    ...(moved.length ? {} : { isError: true }),
  };
}
