import type { CallToolResult } from '@modelcontextprotocol/server';
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { CHART_TYPE_METADATA, GALLERY_GROUPS } from '@openstudio/core/chart-types/metadata';
import { ImportRefusedError } from '@openstudio/core/errors';
import { isJsonDocument, newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationResult } from '@openstudio/core/operations/types';
import { MAX_PROJECT_BYTES, type StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { isChartId } from '@openstudio/library/chart-id';
import { readLiveChart, resolveChartId, saveChart } from './chart-target';
import { chartLinkLine, operationFailure, textResult, thrownFailure, writeResult } from './results';
import { rowsText } from './rows-csv';
import type { ToolContext } from './run';

export async function listChartTypes(): Promise<CallToolResult> {
  return textResult(
    GALLERY_GROUPS.map(({ name, types }) =>
      [
        name,
        ...types.map((id) => {
          const item = CHART_TYPE_METADATA.find((entry) => entry.id === id);
          if (!item) throw new Error(`Missing chart type metadata: ${id}`);
          const roles = item.roles
            .map((role) => `${role.label} (${role.accepts.join(' or ')})`)
            .join('; ');
          return `- ${id}: ${item.name}. Roles: ${roles}`;
        }),
      ].join('\n'),
    ).join('\n\n'),
  );
}

export async function listCharts(input: unknown, context: ToolContext): Promise<CallToolResult> {
  try {
    const query =
      isPlainObject(input) && typeof input.query === 'string' ? input.query.slice(0, 200) : '';
    const charts = (await context.store.list())
      .filter(
        (meta) =>
          meta.deletedAt === undefined && meta.title.toLowerCase().includes(query.toLowerCase()),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
    if (!charts.length)
      return textResult(query ? `No charts match "${query}".` : 'No charts in this folder.');
    const openChart = context.openChart();
    return textResult(
      [
        `${charts.length} ${charts.length === 1 ? 'chart' : 'charts'}`,
        ...charts
          .slice(0, 200)
          .map(
            (meta) =>
              `${meta.id}  ${meta.title}  ${meta.typeLabel}  revision ${meta.revision}${meta.status === 'ok' ? '' : ` (${meta.status === 'damaged' ? 'damaged' : 'newer version'}: ${meta.statusReason})`}${meta.id === openChart ? '  (open in the editor)' : ''}`,
          ),
        ...(charts.length > 200 ? [`and ${charts.length - 200} more; narrow with query.`] : []),
      ].join('\n'),
    );
  } catch (error) {
    return thrownFailure(error, context.logger);
  }
}

export async function readChart(input: unknown, context: ToolContext): Promise<CallToolResult> {
  try {
    const id = isPlainObject(input) && typeof input.id === 'string' ? input.id : undefined;
    const target = resolveChartId({ id }, context);
    const { project, revision } = await readLiveChart(context, target);
    return textResult(
      renderContext(buildAssistantContext(project, { sendRows: true })),
      `Revision: ${revision}`,
      chartLinkLine(context.origin, target),
    );
  } catch (error) {
    return thrownFailure(error, context.logger);
  }
}

function createInput(input: unknown): Record<string, unknown> & { text: string } {
  if (!isPlainObject(input) || (input.csv === undefined) === (input.rows === undefined))
    throw new ImportRefusedError('Supply exactly one of csv or rows.');
  const text = input.csv === undefined ? rowsText(input.rows) : input.csv;
  if (typeof text !== 'string') throw new ImportRefusedError('Supply CSV as text.');
  if (new TextEncoder().encode(text).byteLength > MAX_PROJECT_BYTES)
    throw new ImportRefusedError('Choose a document smaller than 20 MB.');
  if (input.type !== undefined && !CHART_TYPE_METADATA.some(({ id }) => id === input.type))
    throw new ImportRefusedError('Choose a chart type from list_chart_types.');
  return { ...input, text };
}

function chooseInitialType(
  project: StudioProject,
  type: unknown,
  fromJson: boolean,
  context: ToolContext,
): OperationResult | undefined {
  if (fromJson && type === undefined) return;
  return applyOperation(
    project,
    type === undefined
      ? { name: 'chartType.applyFirstSuggestion', input: {} }
      : { name: 'chartType.choose', input: { type } },
    context,
  );
}

export async function createChart(raw: unknown, context: ToolContext): Promise<CallToolResult> {
  try {
    const input = createInput(raw);
    const { text } = input;
    let project = newChartFromText(text);
    const fromJson = isJsonDocument(text);
    const chosen = chooseInitialType(project, input.type, fromJson, context);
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
        context,
      );
      if (!renamed.ok) return operationFailure(renamed, context.logger);
      project = renamed.project;
    }
    const id = context.newId();
    if (!isChartId(id)) throw new Error('The chart id generator returned an invalid id.');
    const meta = await saveChart(context, id, project, { expectedRevision: null });
    const notes = fromJson
      ? []
      : ['Theme: Clarity, as new charts start. Change it with the theme operations.'];
    if (noSuggestion) notes.push('No chart type fits these columns, so it stays a table.');
    if (input.open !== false && !context.requestOpen(id))
      notes.push('No editor tab is open to show it; the Editor link below opens it.');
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
