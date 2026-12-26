import type { CallToolResult } from '@modelcontextprotocol/server';
import { checkAnnual, lineSpacing } from '@openstudio/core/annual-continuity';
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import { measureSummary } from '@openstudio/core/chart-types/measure';
import { CHART_TYPE_METADATA, GALLERY_GROUPS } from '@openstudio/core/chart-types/metadata';
import { ImportRefusedError } from '@openstudio/core/errors';
import { BUNDLED_GEOGRAPHY_IDS } from '@openstudio/core/geography/types';
import { orList } from '@openstudio/core/geography/wording';
import { isJsonDocument, newChartFromText, tableProject } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { geographyNeededBy } from '@openstudio/core/operations/geography-needs';
import type { OperationCall, OperationResult } from '@openstudio/core/operations/types';
import { requireCurrentRows } from '@openstudio/core/preparation';
import { MAX_PROJECT_BYTES, type StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { NewerProjectError } from '@openstudio/core/project-format/version';
import { sequenceWithheld } from '@openstudio/core/sequence';
import { folderStartingTheme } from '@openstudio/core/theme/chart-theme';
import type { StartingTheme } from '@openstudio/core/theme/types';
import { isChartId } from '@openstudio/library/chart-id';
import { type LibraryProject, ProjectError } from '@openstudio/library/projects';
import { NO_VISIBLE_EDITOR, readLiveChart, resolveChartId, saveChart } from './chart-target';
import { DATA_SOURCE_MESSAGE, importedFromColumnar, suppliesOneSource } from './columnar';
import { geographySummary } from './geography-summary';
import { fileSavedChart, filingLabel, requestedDestination } from './project-filing';
import { publicationSummary } from './publication-summary';
import {
  agentInput,
  chartLinkLine,
  operationFailure,
  textResult,
  thrownFailure,
  writeResult,
} from './results';
import { rowsText } from './rows-csv';
import { operationContext, type ToolContext } from './run';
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

export async function listCharts(input: unknown, context: ToolContext): Promise<CallToolResult> {
  try {
    const query =
      isPlainObject(input) && typeof input.query === 'string' ? input.query.slice(0, 200) : '';
    const projectId =
      isPlainObject(input) && typeof input.projectId === 'string' ? input.projectId : undefined;
    const projects = await projectsForListing(context, projectId);
    const charts = (await context.store.list())
      .filter(
        (meta) =>
          meta.deletedAt === undefined &&
          (projectId === undefined || meta.projectId === projectId) &&
          meta.title.toLowerCase().includes(query.toLowerCase()),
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

/** The sentence for a listing with no charts, naming the title query and project it was narrowed to. */
function emptyListing(query: string, project: LibraryProject | undefined): string {
  if (project)
    return query
      ? `No charts in project "${project.name}" match "${query}".`
      : `No charts in project "${project.name}".`;
  return query ? `No charts match "${query}".` : 'No charts in this folder.';
}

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
    const built = buildAssistantContext(project, { sendRows: true });
    if (built.preparationProblem)
      return textResult(
        built.preparationProblem,
        `Chart: ${target}`,
        `Revision: ${revision}`,
        chartLinkLine(context.origin, target),
      );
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

/**
 * The checked input and the new table it brings: a columnar result through core's typed
 * converter, or CSV and rows (as CSV) through the text importer, which also reads JSON documents.
 * @throws {ImportRefusedError} When the data inputs are missing, conflict or are refused on import.
 */
function createInput(
  input: unknown,
  theme?: StartingTheme,
): Record<string, unknown> & { project: StudioProject; fromJson: boolean } {
  if (!isPlainObject(input) || !suppliesOneSource(input))
    throw new ImportRefusedError(DATA_SOURCE_MESSAGE);
  if (input.type !== undefined && !CHART_TYPE_METADATA.some(({ id }) => id === input.type))
    throw new ImportRefusedError('Choose a chart type from list_chart_types.');
  if (input.columnar !== undefined)
    return {
      ...input,
      project: tableProject(importedFromColumnar(input.columnar), theme),
      fromJson: false,
    };
  const text = input.csv === undefined ? rowsText(input.rows) : input.csv;
  if (typeof text !== 'string') throw new ImportRefusedError('Supply CSV as text.');
  if (new TextEncoder().encode(text).byteLength > MAX_PROJECT_BYTES)
    throw new ImportRefusedError('Choose a document smaller than 20 MB.');
  return { ...input, project: newChartFromText(text, theme), fromJson: isJsonDocument(text) };
}

/**
 * The first type chosen for a new chart: the named one, with its geography for a map once that
 * set has loaded, or else the first suggestion. Undefined for a JSON document with no type named.
 * @throws {GeographyLoadError} When the map's set fails to load.
 */
async function chooseInitialType(
  project: StudioProject,
  input: Record<string, unknown>,
  fromJson: boolean,
  context: ToolContext,
): Promise<OperationResult | undefined> {
  const { type, geography } = input;
  if (fromJson && type === undefined) return;
  const call: OperationCall =
    type === undefined
      ? { name: 'chartType.applyFirstSuggestion', input: {} }
      : {
          name: 'chartType.choose',
          input: geography === undefined ? { type } : { type, geography },
        };
  const needed = geographyNeededBy(project, call);
  if (needed !== undefined) await context.boundaries.ensure(needed);
  return applyOperation(project, call, operationContext(context));
}

/** The theme and dark mode the served folder starts charts in, when it names a theme. */
function folderTheme({ folder }: ToolContext): StartingTheme | undefined {
  const theme = folder?.settings().theme;
  return theme ? folderStartingTheme(theme) : undefined;
}

/** The notes a new chart's result carries about how it was made, before the editor note. */
function createdNotes(
  input: Record<string, unknown>,
  project: StudioProject,
  noSuggestion: boolean,
  problem?: string | null,
): string[] {
  return [
    themeSummary(project),
    ...(problem ? [problem] : []),
    ...(noSuggestion ? ['No chart type fits these columns, so it stays a table.'] : []),
    ...(input.type === undefined && input.geography !== undefined
      ? ['geography was ignored: set type to choropleth or symbolMap to make a map.']
      : []),
  ];
}

/** Starts a chart from data in the folder's theme or opens an existing JSON document. */
export async function createChart(raw: unknown, context: ToolContext): Promise<CallToolResult> {
  try {
    const problem = context.folder?.settings().problem;
    const input = createInput(raw, folderTheme(context));
    const { fromJson } = input;
    // `input.project` is the imported StudioProject, so the destination name is read from `raw`.
    const destination = await requestedDestination(context, raw);
    let { project } = input;
    const chosen = await chooseInitialType(project, input, fromJson, context);
    const noSuggestion =
      chosen?.ok === false &&
      input.type === undefined &&
      chosen.reason === 'refused' &&
      chosen.message === 'Choose a chart type.';
    if (chosen?.ok === false && !noSuggestion) return operationFailure(chosen, context.logger);
    if (chosen?.ok) project = chosen.project;
    if (input.title !== undefined) {
      const renamed = applyOperation(
        project,
        { name: 'document.rename', input: { title: input.title } },
        operationContext(context),
      );
      if (!renamed.ok) return operationFailure(renamed, context.logger);
      project = renamed.project;
    }
    const id = context.newId();
    if (!isChartId(id)) throw new Error('The chart id generator returned an invalid id.');
    const notes = createdNotes(input, project, noSuggestion, problem);
    const measure = measureSummary(project, withheldColumns(project).rows);
    if (measure) notes.push(`Showing ${measure}`);
    const meta = await saveChart(context, id, project, { expectedRevision: null });
    if (destination) notes.push(await fileSavedChart(context, id, destination));
    if (input.open !== false && !context.requestOpen(id)) notes.push(NO_VISIBLE_EDITOR);
    return await writeResult(context, {
      id,
      revision: meta.revision,
      labels: [`Created ${meta.typeLabel} "${meta.title}"`],
      notes,
      project,
      image: typeof input.image === 'boolean' ? input.image : undefined,
    });
  } catch (error) {
    return thrownFailure(error, context.logger);
  }
}
