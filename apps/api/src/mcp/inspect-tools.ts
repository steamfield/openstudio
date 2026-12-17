import { z } from '@hono/zod-openapi';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { StaticPNGError } from '@opendata-ai/openchart-vanilla/static-png';
import { computeRows, parseComputeInput } from '@openstudio/core/assistant/compute';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { ProjectFormatError } from '@openstudio/core/errors';
import { MAX_IMAGE_DIMENSION, SIZE_PRESETS } from '@openstudio/core/export-options';
import { readNumber, readOptional, readString } from '@openstudio/core/operations/define';
import { OperationInputError } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { imageFrame } from '@openstudio/core/render-report/frames';
import { changeChart } from './change-tools';
import { attachedInspection, readInspection, readLiveChart, resolveChartId } from './chart-target';
import { renderRefusal } from './map-weight';
import { measuredReport, measureFor, pngResult } from './render';
import { agentInput, operationFailure, reportParts, textResult } from './results';
import type { ToolContext } from './run';
import { checkedSequence, settledPicture } from './settled';
import { tablePictureNotes } from './table-summary';

/** Identify the exact saved draft behind a report, or preview a batch on that draft. */
export async function checkChart(input: unknown, context: ToolContext): Promise<CallToolResult> {
  const stepId = readOptional(input, 'stepId', readString);
  const check = (project: StudioProject) => checkStep(project, context.render, stepId);
  if (isPlainObject(input) && input.operations !== undefined)
    return changeChart(input, context, stepId ? check : true);
  const supplied = readOptional(input, 'id', readString);
  const revision = readOptional(input, 'revision', readNumber);
  const current = await readInspection(context, {
    id: supplied,
    revision,
    preview: stepId !== undefined,
  });
  const project = await attachedInspection(context, current.project);
  const label = [`Chart: ${current.id}`, `Revision: ${current.revision}`];
  if (stepId) return checkStep(project, context.render, stepId, label);
  return textResult(...label, ...reportParts(project, measuredReport(project, context.render)));
}

async function checkStep(
  project: StudioProject,
  render: ToolContext['render'],
  stepId: string | undefined,
  label: string[] = [],
): Promise<CallToolResult> {
  if (!render || !stepId)
    return { ...textResult('Chart rendering is not available on this server.'), isError: true };
  const views = settledPicture(project, render, stepId, { requests: ['chart', 'phone'] });
  return textResult(
    ...label,
    `Settled step ${JSON.stringify(stepId)} (SVG only).`,
    ...render
      .fallbackFonts(project.spec)
      .map(({ wanted, drawn }) => `Drawn with ${drawn} in place of ${wanted}.`),
    ...views.map((view) => view.description),
  );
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
      {
        ok: false,
        reason: 'input',
        message: `No operations in area “${agentInput(area ?? '')}”. Areas: ${areas}.`,
      },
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

/** Render the published image spec at the requested viewport. */
export async function renderChart(input: unknown, context: ToolContext): Promise<CallToolResult> {
  const render = context.render;
  if (!render)
    return {
      ...textResult('Chart rendering is not available on this server.'),
      isError: true,
    };
  const request = renderInput.parse(input);
  const { stepId, operations, revision } = request;
  const draw = (project: StudioProject) => renderProject(project, request, context, render);
  if (operations) return changeChart(request, context, draw);
  const current = await readInspection(context, {
    id: request.id,
    revision,
    preview: stepId !== undefined,
  });
  return draw(await attachedInspection(context, current.project));
}

async function renderProject(
  project: StudioProject,
  { size, format, dark = false, stepId }: z.infer<typeof renderInput>,
  context: ToolContext,
  render: NonNullable<ToolContext['render']>,
): Promise<CallToolResult> {
  const tooHeavy = renderRefusal(project);
  if (tooHeavy)
    return operationFailure({ ok: false, reason: 'refused', message: tooHeavy }, context.logger);
  try {
    const content: CallToolResult['content'] = render
      .fallbackFonts(project.spec)
      .map(({ wanted, drawn }) => ({
        type: 'text',
        text: `Drawn with ${drawn} in place of ${wanted}.`,
      }));
    if (stepId) {
      if (format === 'png')
        return {
          ...textResult('Choose SVG for a sequence step. PNG shows the base chart.'),
          isError: true,
        };
      const [view] = settledPicture(project, render, stepId, { requests: [size ?? 'chart'], dark });
      content.push({ type: 'text', text: view.description }, { type: 'text', text: view.svg });
      return { content };
    }
    const { problem } = checkedSequence(project);
    const { spec, dimensions } = imageFrame(
      project,
      size,
      measureFor(project.spec, render.measure),
    );
    if (problem)
      content.push({
        type: 'text',
        text: 'Playback blocked. Static images show the base chart only.',
      });
    content.push(...tablePictureNotes(project, dimensions.width));
    content.push(
      format === 'svg'
        ? { type: 'text', text: render.svg(spec, dimensions, dark) }
        : await pngResult(render, spec, dimensions, dark),
    );
    return { content };
  } catch (error) {
    return renderFailure(error, project, context);
  }
}

export const operations = z
  .array(z.strictObject({ name: z.string(), input: z.record(z.string(), z.unknown()) }))
  .min(1);

export const renderInput = z.strictObject({
  revision: z.number().int().positive().optional(),
  stepId: z.string().min(1).optional(),
  operations: operations.optional(),
  id: z.string().optional().describe('Chart id; omit to use the open editor chart.'),
  size: z
    .union([
      z.enum(SIZE_PRESETS.map(({ id }) => id)),
      z.strictObject({
        width: z.number().positive().max(MAX_IMAGE_DIMENSION),
        height: z.number().positive().max(MAX_IMAGE_DIMENSION),
      }),
    ])
    .optional(),
  format: z.enum(['png', 'svg']).optional(),
  dark: z.boolean().optional(),
});

function renderFailure(
  error: unknown,
  project: Parameters<typeof measuredReport>[0],
  context: ToolContext,
): CallToolResult {
  if (
    error instanceof StaticPNGError ||
    error instanceof ProjectFormatError ||
    error instanceof OperationInputError
  )
    return operationFailure({ ok: false, reason: 'input', message: error.message }, context.logger);
  const report = measuredReport(project, context.render);
  if (report.failure)
    return operationFailure(
      { ok: false, reason: 'invalid', message: report.failure.message },
      context.logger,
    );
  throw error;
}
