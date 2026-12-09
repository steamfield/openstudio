/** Refine's Color section for a choropleth: the measure, the palette and the color scale. */
import type { OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import type { JSX } from 'react';
import { Section } from '../../../../ui';

/** Props for {@link ColorSection}. */
export interface ColorSectionProps {
  /** The map's project, whose spec holds the measure and scale. */
  project: StudioProject;
  /** The operations the map type lists for this section. */
  operations: readonly OperationName[];
}

/**
 * The measure select (`map.setMeasure`), the palette (`map.setPalette`), and the scale, Continuous
 * or Steps with its method, step count, breaks and midpoint (`map.setColorScale`), over the
 * measure's histogram.
 */
export function ColorSection(_props: ColorSectionProps): JSX.Element {
  return <Section title="Color">{null}</Section>;
}
