/** The create_chart tool: builds a chart in memory from one source, then saves, files and opens it. */

import type { CallToolResult } from '@modelcontextprotocol/server';
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import { readMeasure } from '@openstudio/core/chart-types/measure';
import { CHART_TYPE_METADATA } from '@openstudio/core/chart-types/metadata';
import type { ColumnAssignment } from '@openstudio/core/chart-types/types';
import {
  valueAssignment,
  valueColumnCalls,
  valueRefusal,
} from '@openstudio/core/chart-types/value-column';
import { applyOperation, applyOperations } from '@openstudio/core/operations/apply';
import { readOptional, readString } from '@openstudio/core/operations/define';
import { geographyNeededBy } from '@openstudio/core/operations/geography-needs';
import type { OperationCall, OperationResult } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { folderStartingTheme } from '@openstudio/core/theme/chart-theme';
import type { StartingTheme } from '@openstudio/core/theme/types';
import { type AppliedBatch, applyCalls, readCalls, replyChanges } from './change-tools';
import { createInput } from './chart-source';
import { availableChartId, NO_VISIBLE_EDITOR, saveNewChart } from './chart-target';
import { fileSavedChart, requestedDestination } from './project-filing';
import { queryNotes, readQuery, withQuery } from './query-input';
import { agentInput, operationFailure, thrownFailure, writeResult } from './results';
import { operationContext, type ToolContext } from './run';
import { themeSummary } from './theme-summary';

type CreateInput = ReturnType<typeof createInput>;
type Refusal = Extract<OperationResult, { ok: false }>;

/** The project after one step of creation, or why that step was refused. */
type Step = { ok: true; project: StudioProject } | Refusal;

/** What Studio chose for data sent with no type: a chart, a table, or a fallback. */
type Suggested = 'chart' | 'table' | 'grouped' | 'none' | undefined;

/** The chart before it is saved, or the step or operation call that was refused. */
type BuiltChart =
  | (Extract<AppliedBatch, { ok: true }> & { suggested: Suggested })
  | (Pick<Extract<AppliedBatch, { ok: false }>, 'failure'> &
      Partial<Pick<Extract<AppliedBatch, { ok: false }>, 'call'>> & { ok: false });

/** True for a spec or JSON document sent with no type, which keeps the drawing it came with. */
const keepsOwnDrawing = (input: CreateInput) => input.fromJson && input.type === undefined;

/**
 * Why `assignment` cannot be used with the rest of the call, or which of its roles or columns the
 * named type has no place for, since a build would leave those out without saying so.
 */
function refusedAssignment(input: CreateInput): Refusal | undefined {
  if (input.assignment === undefined) return undefined;
  const refused = (message: string): Refusal => ({ ok: false, reason: 'refused', message });
  const named = CHART_TYPE_METADATA.find(({ id }) => id === input.type);
  if (!named) return refused('Name a type with assignment, because its roles depend on the type.');
  if (!named.roles.length)
    return refused(`${named.plural} have no roles to assign. Leave out assignment.`);
  if (input.value !== undefined)
    return refused('Send value or assignment, not both. An assignment names its own values.');
  // The tool's schema has checked the roles and their column lists.
  const assignment = input.assignment as ColumnAssignment;
  for (const [id, columns] of Object.entries(assignment)) {
    if (!columns.length) continue;
    const role = named.roles.find((candidate) => candidate.id === id);
    if (!role) {
      const roles = named.roles.map((candidate) => candidate.id).join(', ');
      return refused(`${named.plural} have no ${id} role. Their roles: ${roles}.`);
    }
    if (columns.length > role.max && !role.stacks)
      return refused(`${named.plural} take one column for ${id}.`);
  }
  return undefined;
}

/** Why `value` cannot be plotted, before the named type can be refused for another reason. */
function refusedValue(input: CreateInput): Refusal | undefined {
  const value = readOptional(input, 'value', readString);
  const named = CHART_TYPE_METADATA.find(({ id }) => id === input.type);
  return named && value !== undefined ? valueRefusal(input.project, named.id, value) : undefined;
}

/** The operation that gives the chart its first type and, for a named one, its columns. */
function initialTypeCall(input: CreateInput): OperationCall {
  const { project, type, geography } = input;
  if (type === undefined) return { name: 'chartType.applyFirstSuggestion', input: {} };
  const value = readOptional(input, 'value', readString);
  const named = CHART_TYPE_METADATA.find(({ id }) => id === type);
  const assignment =
    input.assignment ??
    (named && value !== undefined ? valueAssignment(project, named.id, value) : undefined);
  return {
    name: 'chartType.choose',
    input: {
      type,
      ...(geography === undefined ? {} : { geography }),
      ...(assignment === undefined ? {} : { assignment }),
    },
  };
}

/**
 * The project in its first type: the named one, built from `assignment` when the call has one or
 * plotting `value` where the type has a role for it, and with its geography for a map once that
 * set has loaded, or else the first suggestion. It stays as imported when it keeps its own
 * drawing, and stays a table when the first suggestion fails.
 * @throws {GeographyLoadError} When the map's set fails to load.
 */
async function withInitialType(
  input: CreateInput,
  context: ToolContext,
): Promise<Refusal | { ok: true; project: StudioProject; suggested: Suggested }> {
  const { project, type } = input;
  if (keepsOwnDrawing(input)) return { ok: true, project, suggested: undefined };
  const call = initialTypeCall(input);
  const needed = geographyNeededBy(project, call);
  if (needed !== undefined) await context.boundaries.ensure(needed);
  const chosen = applyOperation(project, call, operationContext(context));
  if (chosen.ok) {
    const kind = chosen.project.chartType === 'table' ? 'table' : 'chart';
    return { ok: true, project: chosen.project, suggested: type === undefined ? kind : undefined };
  }
  if (
    type !== undefined ||
    chosen.reason !== 'refused' ||
    chosen.message !== 'Choose a chart type.'
  )
    return chosen;
  const grouped = ['grouped-bar', 'grouped-column'].every(
    (type) =>
      applyOperation(
        project,
        { name: 'chartType.choose', input: { type } },
        operationContext(context),
      ).ok,
  );
  return { ok: true, project, suggested: grouped ? 'grouped' : 'none' };
}

/** The project plotting the `value` column in the type it has, or as it was with no `value`. */
function withValue(project: StudioProject, input: CreateInput, context: ToolContext): Step {
  const value = readOptional(input, 'value', readString);
  if (value === undefined) return { ok: true, project };
  if (keepsOwnDrawing(input))
    return {
      ok: false,
      reason: 'refused',
      message: `“${agentInput(value)}” was not plotted, because a spec or JSON document sent without a type keeps its own drawing. Leave out value and use operations to change what it plots.`,
    };
  const calls = valueColumnCalls(project, value);
  return Array.isArray(calls) ? applyOperations(project, calls, operationContext(context)) : calls;
}

function withTitle(project: StudioProject, input: CreateInput, context: ToolContext): Step {
  if (input.title === undefined) return { ok: true, project };
  const rename: OperationCall = { name: 'document.rename', input: { title: input.title } };
  return applyOperation(project, rename, operationContext(context));
}

/**
 * The finished chart in memory: its type, value and title, then the caller's operations in order.
 * @throws {GeographyLoadError} When the map type's set fails to load.
 */
async function buildChart(
  input: CreateInput,
  calls: readonly OperationCall[],
  context: ToolContext,
): Promise<BuiltChart> {
  const refused = refusedAssignment(input) ?? refusedValue(input);
  if (refused) return { ok: false, failure: refused };
  const typed = await withInitialType(input, context);
  if (!typed.ok) return { ok: false, failure: typed };
  const valued = withValue(typed.project, input, context);
  if (!valued.ok) return { ok: false, failure: valued };
  const titled = withTitle(valued.project, input, context);
  if (!titled.ok) return { ok: false, failure: titled };
  const edited = await applyCalls(titled.project, calls, context);
  return edited.ok ? { ...edited, suggested: typed.suggested } : edited;
}

/** The theme and dark mode the served folder starts charts in, when it names a theme. */
function folderTheme({ folder }: ToolContext): StartingTheme | undefined {
  const theme = folder?.settings().theme;
  return theme ? folderStartingTheme(theme) : undefined;
}

/** The plotted columns, and how to choose another when the caller could have and did not. */
function measureNote(input: CreateInput, project: StudioProject): string | undefined {
  const measure = readMeasure(project, withheldColumns(project).rows);
  if (!measure) return undefined;
  const offersValue =
    measure.hasAlternatives &&
    input.value === undefined &&
    input.assignment === undefined &&
    !keepsOwnDrawing(input);
  return `Showing ${measure.sentence}${offersValue ? ' Pass value to plot another.' : ''}`;
}

/**
 * What the reply says about how the chart was made: the operations' notices, then its theme, type
 * and plotted columns.
 */
function createdNotes(
  input: CreateInput,
  { project, changes, suggested }: Extract<BuiltChart, { ok: true }>,
  problem?: string | null,
): string[] {
  const notes = changes.flatMap(({ notice }) => (notice ? [notice] : []));
  notes.push(themeSummary(project));
  if (problem) notes.push(problem);
  if (project.chartType === 'table' && suggested === 'grouped')
    notes.push(
      'Studio could not build its first suggestion, so this stays a table. Try grouped-bar or grouped-column.',
    );
  if (project.chartType === 'table' && (suggested === 'table' || suggested === 'none')) {
    const reason =
      suggested === 'none'
        ? 'Studio could not suggest a chart, so this stays a table.'
        : 'Studio suggested a table.';
    notes.push(`${reason} Name a type from list_chart_types to try it.`);
  }
  if (input.type === undefined && input.geography !== undefined)
    notes.push('geography was ignored: set type to choropleth or symbolMap to make a map.');
  const measure = measureNote(input, project);
  if (measure) notes.push(measure);
  return notes;
}

/**
 * Starts a chart from data in the folder's theme or opens an existing JSON document, plots the
 * `value` column and applies the caller's operations. Nothing is saved until all of it has worked.
 */
export async function createChart(raw: unknown, context: ToolContext): Promise<CallToolResult> {
  try {
    const id = await availableChartId(context, isPlainObject(raw) ? raw.id : undefined);
    const folder = context.folder?.settings();
    const input = createInput(raw, folderTheme(context), folder?.settings.height);
    const calls = input.operations === undefined ? [] : readCalls(input.operations);
    if (!Array.isArray(calls)) return operationFailure(calls.failure, context.logger, calls.call);
    // `input.project` is the imported StudioProject, so the destination name is read from `raw`.
    const destination = await requestedDestination(context, raw);
    const built = await buildChart(input, calls, context);
    if (!built.ok) return operationFailure(built.failure, context.logger, built.call);
    const query = readQuery(input, context.now());
    const project = withQuery(built.project, query);
    const notes = [...createdNotes(input, built, folder?.problem), ...queryNotes(query)];
    const meta = await saveNewChart(context, id, project, replyChanges(built.changes));
    if (destination) notes.push(await fileSavedChart(context, id, destination));
    if (input.open !== false && !context.requestOpen(id)) notes.push(NO_VISIBLE_EDITOR);
    return await writeResult(context, {
      id,
      revision: meta.revision,
      created: true,
      labels: [`Created ${meta.typeLabel} "${meta.title}"`, ...built.changes.map((c) => c.label)],
      notes,
      project,
      image: typeof input.image === 'boolean' ? input.image : undefined,
    });
  } catch (error) {
    return thrownFailure(error, context.logger);
  }
}
