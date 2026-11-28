import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import type { SegmentedOption, SelectOption } from '../../../ui';

/**
 * Lane e. Building and naming annotations. Pure: ports ChartControls.tsx:494-583.
 * Option lists are declared with their final types; lane e fills them.
 */

/** The unfinished annotation the Annotations section holds in its drafts. */
export interface AnnotationDraft {
  /** A reference line or a text callout. */
  kind: 'refline' | 'text';
  /** The reference line's axis. */
  axis: 'x' | 'y';
  /** The x anchor as typed. */
  x: string;
  /** The y anchor as typed. */
  y: string;
  /** The label or callout text. */
  text: string;
}

/** refline "Reference line", text "Text callout". */
export const ANNOTATION_KIND_OPTIONS: readonly SegmentedOption<AnnotationDraft['kind']>[] = [];
/** y "Y · horizontal line", x "X · vertical line". */
export const REFERENCE_AXIS_OPTIONS: readonly SelectOption<AnnotationDraft['axis']>[] = [];

/**
 * The annotation `draft` describes on `chart`, with id `id`. A reference line is
 * `{ id, type: 'refline', [axis]: anchor, label: text, style: 'dashed',
 * responsive: false }`; a text callout is `{ id, type: 'text', x, y, text,
 * responsive: false }`. Anchors on a quantitative axis become numbers.
 * @throws "Enter an anchor value." for a blank anchor, and "Use a numeric anchor
 * on a numeric axis." for text on a quantitative axis.
 */
export function annotationFrom(chart: ChartSpec, draft: AnnotationDraft, id: string): Annotation {
  void chart;
  void draft;
  void id;
  throw new Error('not implemented');
}

/** How the list names an annotation: its text, else its label, else its type. */
export function annotationLabel(annotation: Annotation): string {
  void annotation;
  throw new Error('not implemented');
}
