import { z } from '@hono/zod-openapi';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { StaticPNGError } from '@opendata-ai/openchart-vanilla/static-png';
import { computeRows, parseComputeInput } from '@openstudio/core/assistant/compute';
import { assistantTools } from '@openstudio/core/assistant/tools';
import {
  DEFAULT_IMAGE_OPTIONS,
  imageSpec,
  MAX_IMAGE_DIMENSION,
  SIZE_PRESETS,
} from '@openstudio/core/export-options';
import { readOptional, readString } from '@openstudio/core/operations/define';
import { OperationInputError } from '@openstudio/core/operations/types';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { changeChart } from './change-tools';
import { readLiveChart, resolveChartId } from './chart-target';
import { renderRefusal } from './map-weight';
import { measuredReport, pngResult } from './render';
import { agentInput, operationFailure, reportParts, textResult } from './results';
import type { ToolContext } from './run';

export async function checkChart(input: unknown, context: ToolContext): Promise<CallToolResult> {
  if (isPlainObject(input) && input.operations !== undefined)
    return changeChart(input, context, true);
  const id = resolveChartId({ id: readOptional(input, 'id', readString) }, context);
  const project = await attachedChart(context, id);
  return textResult(...reportParts(project, measuredReport(project, context.render)));
}

/**
 * The live chart `id`, with a bundled map's boundaries attached to a copy for drawing or reporting.
 * @throws {GeographyLoadError} When the map's set fails to load.
 */
async function attachedChart(context: ToolContext, id: string) {
  const { project } = await readLiveChart(context, id);
  return context.boundaries.attachedCopy(project);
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
  if (!context.render)
    return {
      ...textResult('Chart rendering is not available on this server.'),
      isError: true,
    };
  const id = resolveChartId({ id: readOptional(input, 'id', readString) }, context);
  const project = await attachedChart(context, id);
  const { size, format, dark = false } = renderInput.parse(input);
  const tooHeavy = renderRefusal(project);
  if (tooHeavy)
    return operationFailure({ ok: false, reason: 'refused', message: tooHeavy }, context.logger);
  const chartSize = reportSizes(project)[0];
  const preset = typeof size === 'string' ? SIZE_PRESETS.find(({ id }) => id === size) : undefined;
  const dimensions =
    typeof size === 'object'
      ? size
      : {
          width: preset && 'width' in preset ? preset.width : chartSize.width,
          height: preset && 'height' in preset ? preset.height : chartSize.height,
        };
  const options = {
    ...DEFAULT_IMAGE_OPTIONS,
    size: typeof size === 'string' ? { preset: size } : DEFAULT_IMAGE_OPTIONS.size,
  };
  const source = typeof size === 'object' ? fixedSizeSpec(project.spec, size) : project.spec;
  const spec = imageSpec(source, options);
  try {
    const content: CallToolResult['content'] = context.render
      .fallbackFonts(spec)
      .map(({ wanted, drawn }) => ({
        type: 'text',
        text: `Drawn with ${drawn} in place of ${wanted}.`,
      }));
    content.push(
      format === 'svg'
        ? { type: 'text', text: context.render.svg(spec, dimensions, dark) }
        : await pngResult(context.render, spec, dimensions, dark),
    );
    return { content };
  } catch (error) {
    return renderFailure(error, project, context);
  }
}

export const renderInput = z.strictObject({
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

function fixedSizeSpec(
  spec: SupportedSpec,
  size: { width: number; height: number },
): SupportedSpec {
  if ('type' in spec && spec.type === 'table') return spec;
  return { ...spec, ...size, chromeLayout: 'subtract' };
}

function renderFailure(
  error: unknown,
  project: Parameters<typeof measuredReport>[0],
  context: ToolContext,
): CallToolResult {
  if (error instanceof StaticPNGError)
    return operationFailure({ ok: false, reason: 'input', message: error.message }, context.logger);
  const report = measuredReport(project, context.render);
  if (report.failure)
    return operationFailure(
      { ok: false, reason: 'invalid', message: report.failure.message },
      context.logger,
    );
  throw error;
}
