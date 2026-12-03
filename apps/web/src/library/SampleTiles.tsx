/** The sample charts a new chart can start from, drawn as tiles. */

import type { StudioProject } from '@openstudio/core/project';

/** Props for {@link SampleTiles}. */
export interface SampleTilesProps {
  pending: boolean;
  /** Opens the sample whose project `buildProject` returns. */
  onChoose(buildProject: () => StudioProject): void;
}

/** Scaffold: built in phase 4 lane a. */
export function SampleTiles(_props: SampleTilesProps) {
  return null;
}
