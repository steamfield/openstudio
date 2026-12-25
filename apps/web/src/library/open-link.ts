/** Reads a chart link end to end and picks the editor step its chart opens on. */

import { ChartLinkError } from '@openstudio/core/chart-link/errors';
import { linkedChart } from '@openstudio/core/chart-link/linked-chart';
import { decodeJsonPayload, decodeSpecPayload } from '@openstudio/core/chart-link/payload';
import { readChartLink } from '@openstudio/core/chart-link/read-link';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import type { StudioProject } from '@openstudio/core/project';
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

/**
 * The new project a link holds. Saves nothing.
 * @param parameters - Everything after `#/open?`, undecoded.
 * @throws {ChartLinkError} When the link itself cannot be read.
 * @throws {ProjectFormatError} When its spec is invalid or not one Studio edits.
 * @throws {ImportRefusedError} When its spec passes an import limit.
 */
export async function openLink(parameters: string): Promise<StudioProject> {
  const { form, payload } = readChartLink(parameters);
  const text = form === 'spec' ? await decodeSpecPayload(payload) : decodeJsonPayload(payload);
  return linkedChart(text);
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
