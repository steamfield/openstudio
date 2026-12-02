import type { CallToolResult } from '@modelcontextprotocol/server';
import { computeRows, parseComputeInput } from '@openstudio/core/assistant/compute';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { readOptional, readString } from '@openstudio/core/operations/define';
import { OperationInputError } from '@openstudio/core/operations/types';
import { formatReport } from '@openstudio/core/render-report/format';
import { renderReport } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { readLiveChart, resolveChartId } from './chart-target';
import { operationFailure, textResult } from './results';
import type { ToolContext } from './run';

export async function checkChart(input: unknown, context: ToolContext): Promise<CallToolResult> {
  const id = resolveChartId({ id: readOptional(input, 'id', readString) }, context);
  const { project } = await readLiveChart(context, id);
  return textResult(formatReport(renderReport(project, reportSizes(project))));
}

export async function computeChartRows(
  input: unknown,
  context: ToolContext,
): Promise<CallToolResult> {
  try {
    const parsed = parseComputeInput(input);
    const id = resolveChartId({ id: readOptional(input, 'id', readString) }, context);
    const { project } = await readLiveChart(context, id);
    return textResult(JSON.stringify(computeRows(project, parsed, { sendRows: true })));
  } catch (error) {
    if (!(error instanceof OperationInputError)) throw error;
    return operationFailure({ ok: false, reason: 'input', message: error.message }, context.logger);
  }
}

export async function listOperations(
  input: unknown,
  context: ToolContext,
): Promise<CallToolResult> {
  const area = readOptional(input, 'area', readString);
  const tools = assistantTools();
  const listed = tools.filter(
    (tool) => area === undefined || tool.operation.startsWith(`${area}.`),
  );
  if (!listed.length) {
    const areas = [...new Set(tools.map((tool) => tool.operation.split('.')[0]))].join(', ');
    return operationFailure(
      { ok: false, reason: 'input', message: `No operations in area “${area}”. Areas: ${areas}.` },
      context.logger,
    );
  }
  return textResult(
    JSON.stringify(
      listed.map(({ operation, description, input: inputSchema }) => ({
        name: operation,
        description,
        inputSchema,
      })),
    ),
  );
}
