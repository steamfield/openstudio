/** Reads a chart link end to end and picks the editor step its chart opens on. */

import { ChartLinkError } from '@openstudio/core/chart-link/errors';
import { linkSource } from '@openstudio/core/chart-link/link-source';
import { linkedChart } from '@openstudio/core/chart-link/linked-chart';
import { decodeJsonPayload, decodeSpecPayload } from '@openstudio/core/chart-link/payload';
import { linkForm, readChartLink } from '@openstudio/core/chart-link/read-link';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import type { StudioProject } from '@openstudio/core/project';
import { claimLinkReferrer, reportLinkOpened } from '../app/link-analytics';
import type { EditorRoute } from '../app/routes';

/** The step a linked chart opens on: Chart type for a table, Annotate for a custom chart, else Refine. */
export function linkedChartRoute(project: StudioProject): EditorRoute {
  switch (project.chartType) {
    case 'table':
      return { name: 'visualize', tab: 'chart-type' };
    case 'custom':
      return { name: 'visualize', tab: 'annotate' };
    default:
      return { name: 'visualize', tab: 'refine' };
  }
}

function failureOutcome(cause: unknown) {
  if (cause instanceof ChartLinkError) return cause.reason;
  if (cause instanceof ProjectFormatError) return 'refused';
  if (cause instanceof ImportRefusedError) return 'limit';
  return 'unexpected';
}

/**
 * The new project a link holds. Saves nothing.
 * @param parameters - Everything after `#/open?`, undecoded.
 * @throws {ChartLinkError} When the link itself cannot be read.
 * @throws {ProjectFormatError} When its spec is invalid or not one Studio edits.
 * @throws {ImportRefusedError} When its spec passes an import limit.
 */
export async function openLink(parameters: string): Promise<StudioProject> {
  const link = { source: linkSource(parameters), includeReferrer: claimLinkReferrer() };
  try {
    const { form, payload } = readChartLink(parameters);
    const text = form === 'spec' ? await decodeSpecPayload(payload) : decodeJsonPayload(payload);
    const project = linkedChart(text);
    void reportLinkOpened({ ...link, form, outcome: 'opened' });
    return project;
  } catch (cause) {
    void reportLinkOpened({ ...link, form: linkForm(parameters), outcome: failureOutcome(cause) });
    throw cause;
  }
}

/**
 * Whether `cause` is a refusal of the link or its spec, with a message written to be shown. Its own
 * cause can quote the link's text, so a refusal is never logged.
 */
export function isLinkRefusal(cause: unknown): cause is Error {
  return (
    cause instanceof ChartLinkError ||
    cause instanceof ProjectFormatError ||
    cause instanceof ImportRefusedError
  );
}
