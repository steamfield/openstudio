import type { CallToolResult } from '@modelcontextprotocol/server';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import type { OperationResult } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { formatReport } from '@openstudio/core/render-report/format';
import { renderReport } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { chartPath } from '@openstudio/library/chart-link';
import { ChartNotFoundError, StaleWriteError } from '@openstudio/library/errors';
import { stdSerializers } from 'pino';
import type { Logger } from '../logging';
import type { ToolContext } from './run';

const UNEXPECTED = 'OpenStudio could not finish that. The server log has the details.';

const loggedCause = (cause: unknown) =>
  cause instanceof Error ? stdSerializers.err(cause) : cause;

/** One text block, preserving the order of the supplied paragraphs. */
export function textResult(...parts: string[]): CallToolResult {
  return { content: [{ type: 'text', text: parts.filter(Boolean).join('\n\n') }] };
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

/** Log unexpected failures once; never expose their messages to the client. */
export function thrownFailure(error: unknown, logger: Logger): CallToolResult {
  if (
    error instanceof ChartNotFoundError ||
    error instanceof StaleWriteError ||
    error instanceof ProjectFormatError ||
    error instanceof ImportRefusedError ||
    error instanceof SyntaxError
  )
    return failure(error.message);
  logger.error({ cause: loggedCause(error) }, 'MCP tool failed');
  return failure(UNEXPECTED);
}

export function chartLinkLine(origin: string, id: string): string {
  return `Editor: ${origin.replace(/\/$/, '')}/${chartPath(id)}`;
}

/** Phase 1 writes include text feedback; image attachment follows in phase 4. */
export function writeResult(
  context: ToolContext,
  written: {
    id: string;
    revision: number;
    labels: string[];
    notes?: string[];
    project: StudioProject;
    image?: boolean;
  },
): CallToolResult {
  return textResult(
    ...written.labels,
    ...(written.notes ?? []),
    `Chart: ${written.id}`,
    `Revision: ${written.revision}`,
    chartLinkLine(context.origin, written.id),
    formatReport(renderReport(written.project, reportSizes(written.project))),
  );
}
