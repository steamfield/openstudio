import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';

/**
 * Lane e. Section "Annotations", with the annotation count as its meta. Ports
 * ChartControls.tsx:481-590.
 *
 * Contract:
 * - The list: each annotation's `annotationLabel`, with a text Button "Remove"
 *   whose `aria-label` is "Remove annotation N" (1-based).
 * - Segmented "Annotation type" (`ANNOTATION_KIND_OPTIONS`), Select "Reference
 *   axis" for a reference line (`REFERENCE_AXIS_OPTIONS`), then TextFields "X
 *   anchor", "Y anchor" and "Annotation text" as the kind needs them. These are
 *   drafts, not commit-on-blur fields, kept in `useAuthoringDraft` under
 *   'annotation.kind', 'annotation.axis', 'annotation.x', 'annotation.y' and
 *   'annotation.text', because the phone test relies on those keys.
 * - Secondary Button "Add annotation", disabled without text, calls
 *   `annotationFrom(chart, draft, crypto.randomUUID())`; a throw shows
 *   `role="alert"`, success clears the text.
 */

/** Props for {@link AnnotationsSection}. */
export interface AnnotationsSectionProps {
  /** The chart whose annotations these are. */
  chart: ChartSpec;
  /** Commits the edited annotations. */
  onChange(spec: ChartSpec): void;
}

/** The annotations section. */
export function AnnotationsSection({ chart, onChange }: AnnotationsSectionProps): JSX.Element {
  void chart;
  void onChange;
  return <div data-stub="AnnotationsSection" />;
}
