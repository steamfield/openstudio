/** Reads a chart link end to end and picks the editor step its chart opens on. */

import type { StudioProject } from '@openstudio/core/project';
import type { EditorRoute } from '../app/routes';

/** The step a linked chart opens on: Chart type for a table, Annotate for a custom chart, else Refine. */
export function linkedChartRoute(_project: StudioProject): EditorRoute {
  throw new Error('not implemented');
}

/**
 * The new project a link holds. Saves nothing.
 * @param parameters - Everything after `#/open?`, undecoded.
 * @throws {ChartLinkError} When the link itself cannot be read.
 * @throws {ProjectFormatError} When its spec is invalid or not one Studio edits.
 * @throws {ImportRefusedError} When its spec passes an import limit.
 */
export async function openLink(_parameters: string): Promise<StudioProject> {
  throw new Error('not implemented');
}
