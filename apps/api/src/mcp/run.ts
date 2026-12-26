/** Defines tool dependencies and the shared execution and logging boundary. */

import type { z } from '@hono/zod-openapi';
import type { CallToolResult } from '@modelcontextprotocol/server';
import type { ChartPart } from '@openstudio/core/changed-parts';
import type { OperationContext } from '@openstudio/core/operations/types';
import type { MeasureText } from '@openstudio/core/render-report/report';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { FolderSettingsState } from '@openstudio/library/folder-settings';
import type { ServerGeography } from '../geography';
import type { Logger } from '../logging';
import type { RouteStore } from '../routes/charts';
import { thrownFailure } from './results';

/** Event name for a completed or rejected MCP tool call. */
export const MCP_TOOL_EVENT = 'mcp.tool';

/** Rendering services used by image and report tools. */
export interface RenderDeps {
  measure: MeasureText;
  fallbackFonts(spec: SupportedSpec): { wanted: string; drawn: string }[];
  png(
    spec: SupportedSpec,
    size: { width: number; height: number },
    dark: boolean,
  ): Promise<Uint8Array>;
  svg(
    spec: SupportedSpec,
    size: { width: number; height: number },
    dark: boolean,
  ): { svg: string; bounds: { width: number; height: number } };
}

/**
 * What a handler adds to its call's log record. The part names show how often a refusal over a
 * person's work is then accepted, so they are logged at every setting, names only. A list is
 * absent when it would be empty.
 */
export interface CallRecord {
  chartId?: string;
  revisionBefore?: number;
  revisionAfter?: number;
  /** A person's parts that stopped the save. */
  refusedParts?: ChartPart[];
  /** A person's parts that were saved over with leave. */
  acceptedParts?: ChartPart[];
}

/** Dependencies and request state for one member-bound tool call. */
export interface ToolContext {
  folder: { path: string; settings(): FolderSettingsState } | null;
  member: string | null;
  store: RouteStore;
  clientName: string;
  origin: string;
  now(): number;
  newId(): string;
  logger: Logger;
  openChart(): string | null;
  requestOpen(id: string): boolean;
  render: RenderDeps | null;
  /** This server's bundled boundary sets, loaded before a call that needs one and for pictures. */
  boundaries: ServerGeography;
  call: CallRecord;
  toolRan?: boolean;
  era?: 'modern' | 'legacy';
  requestId?: string;
  signal?: AbortSignal;
  logArgs?: boolean;
}

/**
 * Supplies the same id source, loaded maps and starting height for writes and previews.
 */
export function operationContext(context: ToolContext): OperationContext {
  return {
    now: () => context.now(),
    newId: () => context.newId(),
    geography: context.boundaries.lookup,
    newChartHeight: context.folder?.settings().settings.height,
  };
}

/** A registered tool and its public input schema. */
export interface McpTool {
  name: string;
  description: string;
  inputSchema: z.ZodObject;
  handler(input: unknown, context: ToolContext): Promise<CallToolResult>;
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

/** A review can include a sample of the submitted rows. Keep it out of the error log. */
function errorForLog(tool: string, result?: CallToolResult) {
  if (!result?.isError) return;
  if (tool === 'replace_data' && result.structuredContent) return 'Data replacement needs review.';
  return result.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n');
}

/** Shared record builder for handlers and calls rejected before a handler runs. */
export function recordToolCall(
  context: ToolContext,
  call: {
    tool: string;
    input: unknown;
    outcome: 'ok' | 'error' | 'rejected';
    started: number;
    result?: CallToolResult;
  },
): void {
  context.logger.info(
    {
      event: MCP_TOOL_EVENT,
      tool: call.tool,
      client: context.clientName,
      era: context.era,
      chartId: null,
      revisionBefore: null,
      revisionAfter: null,
      ...context.call,
      outcome: call.outcome,
      error: errorForLog(call.tool, call.result),
      durationMs: performance.now() - call.started,
      ...(call.result ? resultSize(call.result) : { resultChars: 0, imageBytes: 0 }),
      ...(context.logArgs
        ? {
            arguments: new TextDecoder().decode(
              new TextEncoder().encode(JSON.stringify(call.input) ?? 'null').slice(0, 4096),
              { stream: true },
            ),
          }
        : {}),
    },
    MCP_TOOL_EVENT,
  );
}

/** Every registered handler runs through this error and logging boundary. */
export async function runTool(
  tool: McpTool,
  input: unknown,
  context: ToolContext,
): Promise<CallToolResult> {
  const started = performance.now();
  context.toolRan = true;
  context.call = {};
  let result: CallToolResult;
  try {
    result = await tool.handler(input, context);
  } catch (error) {
    result = thrownFailure(error, context.logger);
  }
  recordToolCall(context, {
    tool: tool.name,
    input,
    outcome: result.isError ? 'error' : 'ok',
    started,
    result,
  });
  return result;
}
