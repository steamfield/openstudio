/** Formats tool responses and reports expected and unexpected failures. */

import type { CallToolResult } from '@modelcontextprotocol/server';
import { StaticPNGError } from '@opendata-ai/openchart-vanilla/static-png';
import { SeveralValuesError } from '@openstudio/core/chart-types/value-column';
import { GeographyLoadError, ProjectFormatError } from '@openstudio/core/errors';
import { SocialLossError, socialResets } from '@openstudio/core/operations/social-guard';
import { OperationInputError, type OperationResult } from '@openstudio/core/operations/types';
import { preparationProblem } from '@openstudio/core/preparation';
import type { StudioProject } from '@openstudio/core/project';
import { formatReport } from '@openstudio/core/render-report/format';
import { measureFor } from '@openstudio/core/render-report/measure';

import { sequenceReport } from '@openstudio/core/sequence';

import { chartPath } from '@openstudio/library/chart-link';
import { PLACE_ID } from '@openstudio/library/folder-settings';
import { statusFor } from '@openstudio/library/wire';
import { stdSerializers } from 'pino';
import type { Logger } from '../logging';
import { pictureLeftOut } from './map-weight';
import { matchSummary } from './match-summary';
import { atFolderWidth, pictureFrame } from './picture-size';
import { measuredReport, pngResult } from './render';
import type { ToolContext } from './run';
import { tableSummary } from './table-summary';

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

/**
 * The sentence for a bundled set that failed to load on the server, logged once as a warning with
 * its cause. The editor's "check the connection" does not apply here.
 */
function loadFailureMessage(error: GeographyLoadError, logger: Logger): string {
  logger.warn({ cause: loggedCause(error.cause) }, 'MCP geography load failed');
  return `The ${error.setName} boundaries could not be loaded on the server. Retry the call; the chart was not changed.`;
}

/**
 * Expected operation refusals retain their author-facing explanation; a set that failed to load
 * before a call is said in the server's words. Either names the call when `call` is given.
 */
export function operationFailure(
  result: Extract<OperationResult, { ok: false }> | GeographyLoadError,
  logger: Logger,
  call?: { index: number; name: string },
): CallToolResult {
  let message: string;
  if (result instanceof GeographyLoadError) message = loadFailureMessage(result, logger);
  else if (result.reason === 'unexpected') {
    logger.error({ cause: loggedCause(result.cause) }, 'MCP operation failed');
    message = UNEXPECTED;
  } else if (result.cause instanceof SocialLossError) {
    const resets = socialResets(result.cause.losses);
    const sample = JSON.stringify(resets.slice(0, 12));
    message = `${result.message} Required resets (${Math.min(12, resets.length)} of ${resets.length}) ${sample}`;
  } else if (result.cause instanceof SeveralValuesError)
    message = `${result.cause.choices} To plot several, send an assignment with the type that names its labels and values.`;
  else message = result.message;
  return failure(call ? `Call ${call.index + 1} (${call.name}): ${message}` : message);
}

/**
 * Log unexpected failures once; never expose their messages to the client. A boundary set that
 * failed to load is said in the server's words and logged as a warning with its cause.
 */
export function thrownFailure(error: unknown, logger: Logger): CallToolResult {
  if (error instanceof GeographyLoadError) return failure(loadFailureMessage(error, logger));
  const refusal = statusFor(error, { conditional: false });
  if (refusal) return failure(refusal.message);
  if (error instanceof OperationInputError || error instanceof SyntaxError)
    return failure(error.message);
  logger.error({ cause: loggedCause(error) }, 'MCP tool failed');
  return failure(UNEXPECTED);
}

/** A link to the saved chart, or to the pinned source of a duplicate. */
export function chartLinkLine(
  origin: string,
  id: string,
  label: 'Editor' | 'Source editor' = 'Editor',
): string {
  return `${label}: ${origin.replace(/\/$/, '')}/${chartPath(id)}`;
}

/** The blocks of a chart's report: the measured report, then how a map's places matched. */
export function reportParts(
  project: StudioProject,
  report: ReturnType<typeof measuredReport>,
): string[] {
  const match = matchSummary(project);
  return [
    formatReport(report),
    tableSummary(project),
    match ?? '',
    sequenceReport(atFolderWidth(project, report.sizes[0]?.size.width), report),
  ].filter(Boolean);
}

/**
 * The saved project as a picture or report needs it, with bundled boundaries attached to a copy;
 * or, when its set fails to load or its recipe no longer prepares on the attached copy after the
 * save, the note that says so in place of the report. The save stands either way.
 */
async function shownProject(
  context: ToolContext,
  project: StudioProject,
): Promise<{ ok: true; project: StudioProject } | { ok: false; note: string }> {
  const problem = preparationProblem(project);
  if (problem) return { ok: false, note: problem };
  try {
    return { ok: true, project: await context.boundaries.attachedCopy(project) };
  } catch (error) {
    if (error instanceof ProjectFormatError)
      return {
        ok: false,
        note: `The chart was saved, but it could not be reported on or drawn: ${error.message}`,
      };
    if (!(error instanceof GeographyLoadError)) throw error;
    context.logger.warn({ cause: loggedCause(error.cause) }, 'MCP geography load failed');
    return {
      ok: false,
      note: `The chart was saved, but the ${error.setName} boundaries could not be loaded on the server to report on it or draw it. Call check_chart to try again.`,
    };
  }
}

/** The saved chart's location, including the site's markup only for a new file. */
export function savedChartLines(
  { folder, origin }: ToolContext,
  { id, revision }: { id: string; revision: number },
  created = false,
): string[] {
  const lines = [`Chart: ${id}`, `Revision: ${revision}`, chartLinkLine(origin, id)];
  if (!folder) return lines;
  lines.push(`File: ${folder.path.replace(/\/$/, '')}/charts/${id}.studio.json`);
  const place = created && folder.settings().settings.place;
  if (place) lines.push(`For the page: ${place.replaceAll(PLACE_ID, id)}`);
  return lines;
}

/** Saved changes, their measured report and an optional chart-size picture. */
export async function writeResult(
  context: ToolContext,
  written: {
    id: string;
    revision: number;
    labels: string[];
    created?: boolean;
    notes?: string[];
    project: StudioProject;
    image?: boolean;
  },
): Promise<CallToolResult> {
  const saved = [
    ...written.labels,
    ...(written.notes ?? []),
    ...savedChartLines(context, written, written.created),
  ];
  const shown = await shownProject(context, written.project);
  if (!shown.ok) return textResult(...saved, shown.note);
  const project = shown.project;
  const width = context.folder?.settings().settings.width;
  const report = measuredReport(project, context.render, width);
  const parts = [...saved, ...reportParts(project, report)];
  const drawsPicture = context.render && written.image !== false && !report.failure;
  const leftOut = drawsPicture ? pictureLeftOut(project) : undefined;
  if (leftOut) return textResult(...parts, leftOut);
  const result = textResult(...parts);
  if (context.render && drawsPicture) {
    try {
      const frame = pictureFrame(
        project,
        'chart',
        measureFor(project.spec, context.render.measure),
        width,
      );
      result.content.push(await pngResult(context.render, frame.spec, frame.dimensions, false));
    } catch (error) {
      let note: string;
      if (error instanceof StaticPNGError || error instanceof ProjectFormatError)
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
