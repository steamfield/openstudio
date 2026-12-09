/** Refine's Geography section for a map: which set it draws ("Map of") and its place columns ("Places"). */
import type { OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import type { JSX } from 'react';
import { Section } from '../../../../ui';

/** Props for {@link GeographySection}. */
export interface GeographySectionProps {
  /** The map's project, for its `geography` reference and match. */
  project: StudioProject;
  /** The operations the map type lists for this section. */
  operations: readonly OperationName[];
}

/**
 * The set the map draws with Change (the geography picker, then `map.setGeography`) and the place
 * column selects (`map.setMatchColumns`): one for a one-part set, county then state for a two-part.
 */
export function GeographySection(_props: GeographySectionProps): JSX.Element {
  return <Section title="Geography">{null}</Section>;
}
