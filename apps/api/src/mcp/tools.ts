import { z } from '@hono/zod-openapi';
import type { CallToolResult } from '@modelcontextprotocol/server';
import {
  AGGREGATES,
  ANALYTICS,
  ARITHMETIC,
  TIME_UNITS,
} from '@openstudio/core/assistant/compute-schema';
import { CHART_TYPE_METADATA } from '@openstudio/core/chart-types/metadata';
import { SIZE_PRESETS } from '@openstudio/core/export-options';
import type { MeasureText } from '@openstudio/core/render-report/report';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { Logger } from '../logging';
import type { RouteStore } from '../routes/charts';
import { thrownFailure } from './results';

export interface RenderDeps {
  measure: MeasureText;
  png(spec: SupportedSpec, size: { width: number; height: number }, dark: boolean): Uint8Array;
  svg(spec: SupportedSpec, size: { width: number; height: number }, dark: boolean): string;
}

export interface ToolContext {
  store: RouteStore;
  clientName: string;
  origin: string;
  now(): number;
  newId(): string;
  logger: Logger;
  openChart(): string | null;
  requestOpen(id: string): boolean;
  render: RenderDeps | null;
  era?: 'modern' | 'legacy';
  requestId?: string;
  signal?: AbortSignal;
  logArgs?: boolean;
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: z.ZodObject;
  handler(input: unknown, context: ToolContext): Promise<CallToolResult>;
}

const target = {
  id: z.string().optional().describe('Chart id; omit to use the open editor chart.'),
};
const write = {
  ...target,
  revision: z.number().int().positive().optional().describe('Refuse if this revision has changed.'),
  image: z.boolean().optional().describe('Include a PNG with the report (default true).'),
};
const data = {
  csv: z
    .string()
    .optional()
    .describe('CSV text with a header row. Supply exactly one of csv or rows.'),
  rows: z
    .array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])))
    .optional()
    .describe('Rows keyed by column name. Supply exactly one of csv or rows.'),
};
const oneDataSource = (input: { csv?: string; rows?: unknown[] }) =>
  (input.csv === undefined) !== (input.rows === undefined);
const dataMessage = { message: 'Supply exactly one of csv or rows.' };
const sort = z.strictObject({ field: z.string(), order: z.enum(['ascending', 'descending']) });
const names = z.array(z.string());
const summary = z.array(
  z.strictObject({ op: z.enum(AGGREGATES), field: z.string(), as: z.string() }),
);
const transform = z.union([
  z.strictObject({
    filter: z
      .record(z.string(), z.unknown())
      .describe(
        'A field with one comparison (equal, lt, lte, gt, gte, range, oneOf, valid), or and/or/not predicates.',
      ),
  }),
  z.strictObject({
    calculate: z.strictObject({
      op: z.enum(ARITHMETIC),
      field: z.string(),
      field2: z.string().optional(),
      value: z.number().optional(),
    }),
    as: z.string(),
  }),
  z.strictObject({ aggregate: summary, groupby: names }),
  z.strictObject({ joinaggregate: summary, groupby: names.optional() }),
  z.strictObject({
    window: z.array(
      z.strictObject({
        op: z.enum(ANALYTICS),
        field: z.string(),
        as: z.string(),
        offset: z.number().int().nonnegative().optional(),
      }),
    ),
    sort: z.array(sort.extend({ order: z.enum(['ascending', 'descending']).optional() })),
    groupby: names.optional(),
  }),
  z.strictObject({ timeUnit: z.enum(TIME_UNITS), field: z.string(), as: z.string() }),
  z.strictObject({
    bin: z.union([
      z.literal(true),
      z.strictObject({
        step: z.number().positive().optional(),
        maxbins: z.number().int().positive().optional(),
        nice: z.boolean().optional(),
        extent: z.array(z.number()).length(2).optional(),
        scaleType: z.enum(['linear', 'log']).optional(),
      }),
    ]),
    field: z.string(),
    as: z.union([z.string(), z.array(z.string()).length(2)]),
  }),
  z.strictObject({ fold: names, as: z.array(z.string()).length(2).optional() }),
]);

async function notImplemented(): Promise<CallToolResult> {
  throw new Error('not implemented');
}

export const MCP_TOOLS: readonly McpTool[] = [
  {
    name: 'list_chart_types',
    description:
      'List the available chart types in gallery order, with what each is for. Use this before choosing a type for a new chart or changing an existing chart.',
    inputSchema: z.strictObject({}),
    handler: notImplemented,
  },
  {
    name: 'list_charts',
    description:
      'List live charts in the folder, optionally matching their titles. Returns chart ids and metadata so you can choose a chart to read or edit.',
    inputSchema: z.strictObject({ query: z.string().optional() }),
    handler: notImplemented,
  },
  {
    name: 'read_chart',
    description:
      'Read a chart’s columns, settings, prepared rows and recipe, plus its revision and editor link. Use this before editing; identity and hidden columns are withheld and row output is bounded.',
    inputSchema: z.strictObject(target),
    handler: notImplemented,
  },
  {
    name: 'create_chart',
    description:
      'Create a chart from CSV text or rows, choosing a suggested type unless you name one. Returns the id, editor link, revision and render report; a chart with no suitable suggestion stays a table.',
    inputSchema: z
      .strictObject({
        ...data,
        type: z.enum(CHART_TYPE_METADATA.map(({ id }) => id)).optional(),
        title: z.string().optional(),
        image: z.boolean().optional(),
        open: z.boolean().optional().describe('Open the chart in the editor (default true).'),
      })
      .refine(oneDataSource, dataMessage),
    handler: notImplemented,
  },
  {
    name: 'change_chart',
    description:
      'Apply operation calls in order as one all-or-nothing chart change. Use list_operations to find allowed calls; returns change labels, any notice, the new revision and a render report.',
    inputSchema: z.strictObject({
      ...write,
      operations: z
        .array(z.strictObject({ name: z.string(), input: z.record(z.string(), z.unknown()) }))
        .min(1),
    }),
    handler: notImplemented,
  },
  {
    name: 'replace_data',
    description:
      'Replace a chart’s source data with CSV text or rows, optionally mapping old column names to new ones. Returns change labels, any notice, the new revision and a render report; omitted mapping uses matching names.',
    inputSchema: z
      .strictObject({
        ...write,
        ...data,
        mapping: z.record(z.string(), z.string()).optional(),
      })
      .refine(oneDataSource, dataMessage),
    handler: notImplemented,
  },
  {
    name: 'list_operations',
    description:
      'List the operations an agent may apply, with descriptions and input schemas, optionally filtered by area. Use these operation names and schemas to build change_chart calls.',
    inputSchema: z.strictObject({ area: z.string().optional() }),
    handler: notImplemented,
  },
  {
    name: 'compute_rows',
    description:
      'Compute summaries or derived values from prepared chart rows without changing the chart. Transforms run in order, then sorting and projection; returns at most 50 rows and 20 columns plus the total row count, with identity and hidden columns withheld.',
    inputSchema: z.strictObject({
      ...target,
      table: z.enum(['rows', 'points']).optional(),
      transforms: z.array(transform),
      sort: z.array(sort).optional(),
      columns: z.array(z.string()).optional(),
      limit: z.number().int().positive().optional(),
    }),
    handler: notImplemented,
  },
  {
    name: 'check_chart',
    description:
      'Check a chart and return its text render report at chart size and Phone (320 x 400). Use this to inspect layout and warnings; chart size defaults to 768 x 480 and may differ from the live preview.',
    inputSchema: z.strictObject(target),
    handler: notImplemented,
  },
  {
    name: 'render_chart',
    description:
      'Render a chart, table or map as PNG (default) or SVG, at a size preset or explicit dimensions in light or dark mode. Use PNG to judge the picture and SVG for exact inspection; default images have a long edge of at most 1,568 px.',
    inputSchema: z.strictObject({
      ...target,
      format: z.enum(['png', 'svg']).optional(),
      size: z
        .union([
          z.enum(SIZE_PRESETS.map(({ id }) => id)),
          z.strictObject({ width: z.number().positive(), height: z.number().positive() }),
        ])
        .optional(),
      dark: z.boolean().optional(),
    }),
    handler: notImplemented,
  },
];

function argumentId(input: unknown): string | null {
  return input && typeof input === 'object' && 'id' in input && typeof input.id === 'string'
    ? input.id
    : null;
}

function resultSize(result: CallToolResult): { resultChars: number; imageBytes: number } {
  let resultChars = 0;
  let imageBytes = 0;
  for (const block of result.content) {
    if (block.type === 'text') resultChars += block.text.length;
    if (block.type === 'image') {
      const padding = block.data.endsWith('==') ? 2 : Number(block.data.endsWith('='));
      imageBytes += Math.floor((block.data.length * 3) / 4) - padding;
    }
  }
  return { resultChars, imageBytes };
}

/** Every registered handler runs through this error and logging boundary. */
export async function runTool(
  tool: McpTool,
  input: unknown,
  context: ToolContext,
): Promise<CallToolResult> {
  const started = performance.now();
  let result: CallToolResult;
  try {
    result = await tool.handler(input, context);
  } catch (error) {
    result = thrownFailure(error, context.logger);
  }
  const error = result.isError
    ? result.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('\n')
    : undefined;
  const record = {
    event: 'mcp.tool',
    requestId: context.requestId,
    tool: tool.name,
    client: context.clientName,
    era: context.era,
    chartId: argumentId(input),
    outcome: result.isError ? 'error' : 'ok',
    error,
    durationMs: performance.now() - started,
    ...resultSize(result),
    ...(context.logArgs
      ? {
          arguments: new TextDecoder().decode(
            new TextEncoder().encode(JSON.stringify(input)).slice(0, 4096),
            { stream: true },
          ),
        }
      : {}),
  };
  context.logger.info(record, 'mcp.tool');
  return result;
}
