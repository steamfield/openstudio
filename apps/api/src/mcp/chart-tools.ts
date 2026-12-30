/** Lists chart types and saved charts, and reads one chart or a step of its sequence. */

import type { CallToolResult } from '@modelcontextprotocol/server';
import { checkAnnual, lineSpacing } from '@openstudio/core/annual-continuity';
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import { CHART_TYPE_METADATA, GALLERY_GROUPS } from '@openstudio/core/chart-types/metadata';
import { BUNDLED_GEOGRAPHY_IDS } from '@openstudio/core/geography/types';
import { orList } from '@openstudio/core/geography/wording';
import { requireCurrentRows } from '@openstudio/core/preparation';
import type { StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { NewerProjectError } from '@openstudio/core/project-format/version';
import { brokenSteps } from '@openstudio/core/recipe/broken';
import { sequenceWithheld } from '@openstudio/core/sequence';
import { type LibraryProject, ProjectError } from '@openstudio/library/projects';
import { readLiveChart, readPersonParts, resolveChartId } from './chart-target';
import { geographySummary } from './geography-summary';
import { personPartsLine } from './part-approval';
import { filingLabel } from './project-filing';
import { publicationSummary } from './publication-summary';
import { agentInput, chartLinkLine, textResult, thrownFailure } from './results';
import type { ToolContext } from './run';
import { tableSummary } from './table-summary';
import { themeSummary } from './theme-summary';

/** True when a chart type is drawn on a boundary set: core lists a geography section to refine it. */
const isBuiltOnGeography = (item: (typeof CHART_TYPE_METADATA)[number]) =>
  item.refine.some(({ section }) => section === 'geography');

/** The types listed under a gallery group: its tiles, then its types that have no tile yet. */
function groupTypes(group: (typeof GALLERY_GROUPS)[number]): string[] {
  const tiled = new Set<string>(GALLERY_GROUPS.flatMap(({ types }) => types));
  const untiled = CHART_TYPE_METADATA.filter(
    (entry) => entry.group === group.name && !tiled.has(entry.id),
  ).map(({ id }) => id);
  return [...group.types, ...untiled];
}

/** What a map type needs from the table, in the words its line in `list_chart_types` gives. */
const MAP_NEEDS: Readonly<Record<string, string>> = {
  symbolMap:
    'Needs latitude and longitude columns, or a place column, and a geography to draw on (set it even with coordinates):',
};

/** One type's line: its id, name, roles and, for a map, what it needs and the geographies. */
function typeLine(id: string): string {
  const item = CHART_TYPE_METADATA.find((entry) => entry.id === id);
  if (!item) throw new Error(`Missing chart type metadata: ${id}`);
  const roles = item.roles.map((role) => `${role.label} (${role.accepts.join(' or ')})`).join('; ');
  const line = `- ${id}: ${item.name}. Roles: `;
  if (id === 'bar')
    return `${line}${roles}. Choose one value. To compare measures, choose grouped-bar.`;
  if (id === 'grouped-bar')
    return `${line}${roles}. Use several values for wide data, or one value with groupBy for long data.`;
  if (!isBuiltOnGeography(item)) return `${line}${roles}`;
  const needs = MAP_NEEDS[id] ?? 'Needs geography:';
  return `${line}${roles || 'none'}. ${needs} ${orList([...BUNDLED_GEOGRAPHY_IDS])}.`;
}

/** Lists gallery types and the columns and geography they need. */
export async function listChartTypes(): Promise<CallToolResult> {
  return textResult(
    GALLERY_GROUPS.map((group) => [group.name, ...groupTypes(group).map(typeLine)].join('\n')).join(
      '\n\n',
    ),
  );
}

// An unreadable file's statusReason can contain private column names or raw file text.
function listStatus(status: string): string {
  if (status === 'ok') return '';
  if (status === 'damaged') return ' (damaged)';
  return ` (newer version: ${new NewerProjectError().message})`;
}

/**
 * Every project by id, after checking that a requested project filter names one of them.
 * @throws {ProjectError} When the filter names no project.
 */
async function projectsForListing(
  context: ToolContext,
  filter: string | undefined,
): Promise<Map<string, LibraryProject>> {
  const projects = new Map(
    (await context.store.projects.list()).map((project) => [project.id, project]),
  );
  if (filter !== undefined && !projects.has(filter))
    throw new ProjectError(
      `No project has the id ${agentInput(filter)}. Call list_projects for the current ids.`,
    );
  return projects;
}

/** Lists live charts by project, title or id. */
export async function listCharts(input: unknown, context: ToolContext): Promise<CallToolResult> {
  try {
    const query =
      isPlainObject(input) && typeof input.query === 'string' ? input.query.slice(0, 200) : '';
    const projectId =
      isPlainObject(input) && typeof input.projectId === 'string' ? input.projectId : undefined;
    const projects = await projectsForListing(context, projectId);
    const match = query.toLowerCase();
    const charts = (await context.store.list())
      .filter(
        (meta) =>
          meta.deletedAt === undefined &&
          (projectId === undefined || meta.projectId === projectId) &&
          (meta.title.toLowerCase().includes(match) || meta.id.toLowerCase().includes(match)),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
    if (!charts.length) return textResult(emptyListing(query, projects.get(projectId ?? '')));
    const openChart = context.openChart();
    return textResult(
      [
        `${charts.length} ${charts.length === 1 ? 'chart' : 'charts'}`,
        ...charts
          .slice(0, 200)
          .map(
            (meta) =>
              `${meta.id}  ${meta.title}  ${meta.typeLabel}  revision ${meta.revision}${listStatus(meta.status)}${filingLabel(meta, projects)}${meta.pendingData ? '  (waiting for data; fill it with replace_data)' : ''}${meta.id === openChart ? '  (visible in the editor)' : ''}`,
          ),
        ...(charts.length > 200 ? [`and ${charts.length - 200} more; narrow with query.`] : []),
      ].join('\n'),
    );
  } catch (error) {
    return thrownFailure(error, context.logger);
  }
}

/** The sentence for a listing with no charts, naming the query and project it was narrowed to. */
function emptyListing(query: string, project: LibraryProject | undefined): string {
  if (project)
    return query
      ? `No charts in project "${project.name}" match "${query}".`
      : `No charts in project "${project.name}".`;
  return query ? `No charts match "${query}".` : 'No charts in this folder.';
}

/** Describes the current chart or a requested sequence step. */
export async function readChart(input: unknown, context: ToolContext): Promise<CallToolResult> {
  try {
    const id = isPlainObject(input) && typeof input.id === 'string' ? input.id : undefined;
    const target = resolveChartId({ id }, context);
    const { project, revision } = await readLiveChart(context, target);
    const annual = isPlainObject(input) && input.annual === true;
    if (isPlainObject(input) && typeof input.stepId === 'string') {
      if (annual)
        return {
          ...textResult('To check annual observations on the base chart, omit stepId.'),
          isError: true,
        };
      return stepDetail(requireCurrentRows(project), input.stepId, target, revision);
    }
    const personLine = personPartsLine(await readPersonParts(context, target));
    const built = buildAssistantContext(project, { sendRows: true });
    if (built.preparationProblem) {
      const [broken] = brokenSteps(project.source, project.recipe);
      return textResult(
        built.preparationProblem,
        broken
          ? `Broken step: ${JSON.stringify({ id: broken.step.id, kind: broken.step.kind })}`
          : '',
        personLine,
        `Chart: ${target}`,
        `Revision: ${revision}`,
        chartLinkLine(context.origin, target),
      );
    }
    const check = annual ? checkAnnual(project.spec, withheldColumns(project).rows) : undefined;
    if (check?.gaps.length) built.annualGaps = check.gaps;
    return textResult(
      `Chart: ${target}`,
      renderContext(built, 'mcp'),
      themeSummary(project),
      tableSummary(project),
      [lineSpacing(project.spec), check?.message].filter(Boolean).join('\n'),
      publicationSummary(project),
      geographySummary(project) ?? '',
      personLine,
      `Revision: ${revision}`,
      chartLinkLine(context.origin, target),
    );
  } catch (error) {
    return thrownFailure(error, context.logger);
  }
}

function stepDetail(
  project: StudioProject,
  stepId: string,
  target: string,
  revision: number,
): CallToolResult {
  const sequence = project.sequence;
  const step =
    stepId === 'intro' && sequence
      ? { id: 'intro', atMs: 0, style: 'none', durationMs: 0, spec: {}, ...sequence.intro }
      : sequence?.steps.find((s) => s.id === stepId);
  if (!step || !sequence || sequenceWithheld(project))
    return {
      ...textResult(
        'Choose an available step ID from read_chart. Hidden or identity columns cannot be inspected.',
      ),
      isError: true,
    };
  const refs = new Set(step.spec.annotations?.map((a) => a.ref));
  const annotations = sequence.annotations?.filter((a) => refs.has(a.id)) ?? [];
  const detail = JSON.stringify({ id: target, revision, step, annotations });
  if (detail.length > 32000)
    return {
      ...textResult(
        'This step exceeds the inspection limit. Open Steps in the editor to review its annotations.',
      ),
      isError: true,
    };
  return textResult(detail);
}
