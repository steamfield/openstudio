import { z } from '@hono/zod-openapi';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { StaticPNGError } from '@opendata-ai/openchart-vanilla/static-png';
import { computeRows, parseComputeInput } from '@openstudio/core/assistant/compute';
import { ProjectFormatError } from '@openstudio/core/errors';
import { MAX_IMAGE_DIMENSION, SIZE_PRESETS } from '@openstudio/core/export-options';
import { readNumber, readOptional, readString } from '@openstudio/core/operations/define';
import { OperationInputError } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { measureFor } from '@openstudio/core/render-report/measure';
import { starterTitleWarning } from '@openstudio/core/starter-title';
import { changeChart } from './change-tools';
import {
  attachedInspection,
  CHART_ID_DESCRIPTION,
  readInspection,
  readLiveChart,
  resolveChartId,
} from './chart-target';
import { renderRefusal } from './map-weight';
import { operationsIn, unknownAreaMessage } from './operation-areas';
import { atFolderWidth, pictureFrame } from './picture-size';
import { measuredReport, pngResult } from './render';
import { operationFailure, reportParts, textResult } from './results';
import type { ToolContext } from './run';
import { checkedSequence, settledPicture } from './settled';
import { tablePictureNotes } from './table-summary';

/** Identify the exact saved draft behind a report, or preview a batch on that draft. */
export async function checkChart(input: unknown, context: ToolContext): Promise<CallToolResult> {
  const stepId = readOptional(input, 'stepId', readString);
  if (isPlainObject(input) && input.operations !== undefined)
    return changeChart(
      input,
      context,
      stepId ? (project) => checkStep(project, context, stepId) : true,
    );
  const supplied = readOptional(input, 'id', readString);
  const revision = readOptional(input, 'revision', readNumber);
  const current = await readInspection(context, {
    id: supplied,
    revision,
    preview: stepId !== undefined,
  });
  const project = await attachedInspection(context, current.project);
  const label = [`Chart: ${current.id}`, `Revision: ${current.revision}`];
  if (stepId) return checkStep(project, context, stepId, label);
  return textResult(
    ...label,
    ...reportParts(
      project,
      measuredReport(project, context.render, context.folder?.settings().settings.width),
    ),
  );
}

async function checkStep(
  project: StudioProject,
  context: ToolContext,
  stepId: string,
  label: string[] = [],
): Promise<CallToolResult> {
  const { render } = context;
  if (!render)
    return { ...textResult('Chart rendering is not available on this server.'), isError: true };
  const views = settledPicture(
    atFolderWidth(project, context.folder?.settings().settings.width),
    render,
    stepId,
    { requests: ['chart', 'phone'] },
  );
  return textResult(
    ...label,
    `Settled step ${JSON.stringify(stepId)} (SVG only).`,
    starterTitleWarning(project.spec)?.message ?? '',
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

/** The exposed operations with their schemas, all of them or one area's. */
export async function listOperations(
  input: unknown,
  context: ToolContext,
): Promise<CallToolResult> {
  const area = readOptional(input, 'area', readString);
  const listed = operationsIn(area);
  if (!listed.length)
    return operationFailure(
      { ok: false, reason: 'input', message: unknownAreaMessage(area) },
      context.logger,
    );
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

/**
 * Said when a picture of one social size is asked for. Drawing the shared chart instead would
 * show an agent a picture without the size's saved note and legend choices.
 */
export const SOCIAL_PICTURE_UNSUPPORTED =
  'render_chart cannot draw a social size yet, and draws only the shared chart, without any size-specific note or legend choices. Omit socialSize to render the shared chart; read_chart lists the choices saved for each size.';

/** Render the published image spec at the requested viewport. */
export async function renderChart(input: unknown, context: ToolContext): Promise<CallToolResult> {
  const request = renderInput.parse(input);
  if (request.socialSize !== undefined)
    return operationFailure(
      { ok: false, reason: 'refused', message: SOCIAL_PICTURE_UNSUPPORTED },
      context.logger,
    );
  const render = context.render;
  if (!render)
    return {
      ...textResult('Chart rendering is not available on this server.'),
      isError: true,
    };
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
    const width = context.folder?.settings().settings.width;
    const sized = atFolderWidth(project, width);
    if (stepId) {
      if (format === 'png')
        return {
          ...textResult('Choose SVG for a sequence step. PNG shows the base chart.'),
          isError: true,
        };
      const [view] = settledPicture(sized, render, stepId, { requests: [size ?? 'chart'], dark });
      content.push({ type: 'text', text: view.description }, { type: 'text', text: view.svg });
      return { content };
    }
    const { problem } = checkedSequence(sized);
    const { spec, dimensions } = pictureFrame(
      project,
      size,
      measureFor(project.spec, render.measure),
      width,
    );
    if (problem)
      content.push({
        type: 'text',
        text: 'Playback blocked. Static images show the base chart only.',
      });
    content.push(...tablePictureNotes(project, dimensions.width));
    content.push(
      format === 'svg'
        ? { type: 'text', text: render.svg(spec, dimensions, dark).svg }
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
  id: z.string().optional().describe(CHART_ID_DESCRIPTION),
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
  socialSize: z
    .string()
    .optional()
    .describe(
      'A social size ID from read_chart, such as builtin:instagram-portrait. Not supported yet: the call is refused rather than drawing the shared chart.',
    ),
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
  const report = measuredReport(project, context.render, context.folder?.settings().settings.width);
  if (report.failure)
    return operationFailure(
      { ok: false, reason: 'invalid', message: report.failure.message },
      context.logger,
    );
  throw error;
}
