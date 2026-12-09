/** Refine's Match section for a map: the match report and the fixes for places that did not match. */
import type { OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import type { JSX } from 'react';
import { Section } from '../../../../ui';

/** Props for {@link MatchSection}. */
export interface MatchSectionProps {
  /** The map's project, read through `useMapData`. */
  project: StudioProject;
  /** The operations the map type lists for this section. */
  operations: readonly OperationName[];
}

/**
 * How many places matched, then the unmatched, ambiguous and duplicate places with their fixes
 * (`map.assignRegion`, `map.ignorePlace`, the summary step), and the places left off the map.
 */
export function MatchSection(_props: MatchSectionProps): JSX.Element {
  return <Section title="Match">{null}</Section>;
}
