import type { z } from '@hono/zod-openapi';
import type { CallToolResult } from '@modelcontextprotocol/server';
import type { MeasureText } from '@openstudio/core/render-report/report';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { ServerGeography } from '../geography';
import type { Logger } from '../logging';
import type { RouteStore } from '../routes/charts';
import { thrownFailure } from './results';

export const MCP_TOOL_EVENT = 'mcp.tool';

export interface RenderDeps {
  measure: MeasureText;
  fallbackFonts(spec: SupportedSpec): { wanted: string; drawn: string }[];
  png(
    spec: SupportedSpec,
    size: { width: number; height: number },
    dark: boolean,
  ): Promise<Uint8Array>;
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
  /**
   * This server's bundled boundary sets. `mcpRoutes` always sets it; a context built by hand may
   * leave it out while no tool it runs touches a bundled map. Read it with `serverBoundaries`.
   */
  boundaries?: ServerGeography;
  call: { chartId?: string; revisionBefore?: number; revisionAfter?: number };
  toolRan?: boolean;
  era?: 'modern' | 'legacy';
  requestId?: string;
  signal?: AbortSignal;
  logArgs?: boolean;
}

/**
 * The context's boundary sets, for a tool that loads a set or draws a bundled map.
 * @throws {Error} When the context was built without them, a bug in whoever built it.
 */
export function serverBoundaries(context: ToolContext): ServerGeography {
  if (context.boundaries) return context.boundaries;
  throw new Error('This tool context has no boundary sets; build it through mcpRoutes.');
}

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
  const error = call.result?.isError
    ? call.result.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('\n')
    : undefined;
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
      error,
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
