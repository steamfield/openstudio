/** Attaches the saved geography and prepares the server-specific inputs to publishedVersion. */
import type { StudioProject } from '@openstudio/core/project';
import type { VersionInput } from '@openstudio/core/published-folder';
import type { ThemeStore } from '@openstudio/library/theme-types';
import type { FONT_FACES } from '../fonts';
import type { ServerGeography } from '../geography';

export interface RenderInputs {
  geography: ServerGeography;
  themes: ThemeStore;
  bundled: ((typeof FONT_FACES)[number] & { data: Uint8Array })[];
  runtime: string;
}

export interface RenderedProject extends Pick<VersionInput, 'fonts' | 'csv' | 'fallback'> {
  project: StudioProject;
}

/** Prepare the reader projection and static fallback using the saved project. */
export async function renderPublish(
  _project: StudioProject,
  _inputs: RenderInputs,
): Promise<RenderedProject> {
  throw new Error('not implemented');
}
