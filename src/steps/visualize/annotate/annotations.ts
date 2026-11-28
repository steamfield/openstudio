/** Annotation choices and labels for the inspector. */
import type { Annotation } from '@opendata-ai/openchart-core';
import type { AnnotationDraft } from '../../../core/operations/annotate';
import type { SegmentedOption, SelectOption } from '../../../ui';

/** The inspector's annotation draft and the builder that checks its anchors. */
export { type AnnotationDraft, annotationFrom } from '../../../core/operations/annotate';

/** refline "Reference line", text "Text callout". */
export const ANNOTATION_KIND_OPTIONS: readonly SegmentedOption<AnnotationDraft['kind']>[] = [
  { value: 'refline', label: 'Reference line' },
  { value: 'text', label: 'Text callout' },
];

/** y "Y · horizontal line", x "X · vertical line". */
export const REFERENCE_AXIS_OPTIONS: readonly SelectOption<AnnotationDraft['axis']>[] = [
  { value: 'y', label: 'Y · horizontal line' },
  { value: 'x', label: 'X · vertical line' },
];

/** How the list names an annotation: its text, else its label, else its type. */
export function annotationLabel(annotation: Annotation): string {
  return annotation.type === 'text' ? annotation.text : (annotation.label ?? annotation.type);
}
