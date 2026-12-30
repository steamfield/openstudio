/** The note list, typed placement form and selected note settings. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { noteRefusal } from '@openstudio/core/operations/annotation-input';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { optionalChartRef } from '../../../shared/optional-chart-ref';
import { Section } from '../../../ui';
import { AddWithValues } from './AddWithValues';
import { AnnotationList } from './AnnotationList';
import { AnnotationSettings } from './AnnotationSettings';
import { PlacementTools } from './PlacementTools';

/** Props for {@link AnnotationsSection}. @throws Never. */
export interface AnnotationsSectionProps {
  /** The chart whose annotations these are. */
  chart: ChartSpec;
}

/** The annotations section. @throws Never. */
export function AnnotationsSection({ chart }: AnnotationsSectionProps): JSX.Element {
  const { state } = useEditor();
  const change = state.markedChange;
  const part =
    state.selectedPart ??
    (change?.operation.startsWith('annotation.') && change.ref
      ? optionalChartRef(change.ref)
      : null);
  const selectedId = part?.kind === 'annotation' ? part.id : null;
  return (
    <Section
      title="Annotations"
      meta={chart.annotations?.length ? String(chart.annotations.length) : 'None'}
    >
      <PlacementTools chart={chart} />
      {!noteRefusal(chart) && <AddWithValues chart={chart} />}
      <AnnotationList chart={chart} selectedId={selectedId} />
      <AnnotationSettings chart={chart} selectedId={selectedId} />
    </Section>
  );
}
