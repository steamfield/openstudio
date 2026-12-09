import type { CallToolResult } from '@modelcontextprotocol/server';
import { StaticPNGError } from '@opendata-ai/openchart-vanilla/static-png';
import { GeographyLoadError } from '@openstudio/core/errors';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import type { OperationResult } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { formatReport } from '@openstudio/core/render-report/format';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { chartPath } from '@openstudio/library/chart-link';
import { statusFor } from '@openstudio/library/wire';
import { stdSerializers } from 'pino';
import type { Logger } from '../logging';
import { measuredReport, pngResult } from './render';
import type { ToolContext } from './run';

const UNEXPECTED = 'OpenStudio could not finish that. The server log has the details.';

const loggedCause = (cause: unknown) =>
  cause instanceof Error ? stdSerializers.err(cause) : cause;

/** One text block, preserving the order of the supplied paragraphs. */
export function textResult(...parts: string[]): CallToolResult {
  return { content: [{ type: 'text', text: parts.filter(Boolean).join('\n\n') }] };
}

/** Bound agent-supplied text included in a refusal. */
export function agentInput(value: string): string {
  return value.length > 80 ? `${value.slice(0, 80)}…` : value;
}

function failure(message: string): CallToolResult {
  return { ...textResult(message), isError: true };
}

/** Expected operation refusals retain their author-facing explanation. */
export function operationFailure(
  result: Extract<OperationResult, { ok: false }>,
  logger: Logger,
  call?: { index: number; name: string },
): CallToolResult {
  let message = result.message;
  if (result.reason === 'unexpected') {
    logger.error({ cause: loggedCause(result.cause) }, 'MCP operation failed');
    message = UNEXPECTED;
  }
  return failure(call ? `Call ${call.index + 1} (${call.name}): ${message}` : message);
}

/**
 * Log unexpected failures once; never expose their messages to the client. A boundary set that
 * failed to load is said in the server's words, since the editor's "check the connection" does
 * not apply here, and logged as a warning with its cause.
 */
export function thrownFailure(error: unknown, logger: Logger): CallToolResult {
  const refusal = statusFor(error, { conditional: false });
  if (refusal) return failure(refusal.message);
  if (error instanceof SyntaxError) return failure(error.message);
  if (error instanceof GeographyLoadError) {
    logger.warn({ cause: loggedCause(error.cause) }, 'MCP geography load failed');
    return failure(
      `The ${error.setName} boundaries could not be loaded on the server. Retry the call; the chart was not changed.`,
    );
  }
  logger.error({ cause: loggedCause(error) }, 'MCP tool failed');
  return failure(UNEXPECTED);
}

export function chartLinkLine(origin: string, id: string): string {
  return `Editor: ${origin.replace(/\/$/, '')}/${chartPath(id)}`;
}

/** Saved changes, their measured report and an optional chart-size picture. */
export async function writeResult(
  context: ToolContext,
  written: {
    id: string;
    revision: number;
    labels: string[];
    notes?: string[];
    project: StudioProject;
    image?: boolean;
  },
): Promise<CallToolResult> {
  const report = measuredReport(written.project, context.render);
  const parts = [
    ...written.labels,
    ...(written.notes ?? []),
    `Chart: ${written.id}`,
    `Revision: ${written.revision}`,
    chartLinkLine(context.origin, written.id),
    formatReport(report),
  ];
  const result = textResult(...parts);
  if (context.render && written.image !== false && !report.failure) {
    try {
      result.content.push(
        await pngResult(
          context.render,
          imageSpec(written.project.spec, DEFAULT_IMAGE_OPTIONS),
          reportSizes(written.project)[0],
          false,
        ),
      );
    } catch (error) {
      let note: string;
      if (error instanceof StaticPNGError)
        note = `The chart was saved, but its picture could not be rendered: ${error.message}`;
      else {
        context.logger.error({ cause: loggedCause(error) }, 'MCP image failed');
        note =
          'The chart was saved, but its picture could not be rendered. The server log has the details.';
      }
      return textResult(...parts, note);
    }
  }
  return result;
}
