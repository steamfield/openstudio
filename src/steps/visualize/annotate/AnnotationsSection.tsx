/** The note list, typed placement form and selected note settings. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { Section } from '../../../ui';
import { AddWithValues } from './AddWithValues';
import { AnnotationList } from './AnnotationList';
import { AnnotationSettings } from './AnnotationSettings';

/** Props for {@link AnnotationsSection}. @throws Never. */
export interface AnnotationsSectionProps {
  /** The chart whose annotations these are. */
  chart: ChartSpec;
}

/** The annotations section. @throws Never. */
export function AnnotationsSection({ chart }: AnnotationsSectionProps): JSX.Element {
  return (
    <Section
      title="Annotations"
      meta={chart.annotations?.length ? String(chart.annotations.length) : 'None'}
    >
      <p className="type-body text-ink-2">
        <span className="pointer-coarse:hidden">Double-click the chart where the note goes.</span>
        <span className="hidden pointer-coarse:inline">
          Double-tap the chart where the note goes.
        </span>
      </p>
      <AddWithValues chart={chart} />
      <AnnotationList chart={chart} />
      <AnnotationSettings chart={chart} />
    </Section>
  );
}
