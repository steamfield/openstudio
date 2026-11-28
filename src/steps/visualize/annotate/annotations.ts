import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import type { SegmentedOption, SelectOption } from '../../../ui';

/** Building and naming annotations. Pure: no editor state, no DOM. */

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
export const ANNOTATION_KIND_OPTIONS: readonly SegmentedOption<AnnotationDraft['kind']>[] = [
  { value: 'refline', label: 'Reference line' },
  { value: 'text', label: 'Text callout' },
];

/** y "Y · horizontal line", x "X · vertical line". */
export const REFERENCE_AXIS_OPTIONS: readonly SelectOption<AnnotationDraft['axis']>[] = [
  { value: 'y', label: 'Y · horizontal line' },
  { value: 'x', label: 'X · vertical line' },
];

/** The anchor typed for `channel`, as a number on a quantitative axis. */
function anchorOf(chart: ChartSpec, channel: 'x' | 'y', typed: string): string | number {
  if (!typed.trim()) throw new Error('Enter an anchor value.');
  if (chart.encoding[channel]?.type !== 'quantitative') return typed;
  if (!Number.isFinite(Number(typed))) throw new Error('Use a numeric anchor on a numeric axis.');
  return Number(typed);
}

/**
 * The annotation `draft` describes on `chart`, with id `id`. A reference line is
 * `{ id, type: 'refline', [axis]: anchor, label: text, style: 'dashed',
 * responsive: false }`; a text callout is `{ id, type: 'text', x, y, text,
 * responsive: false }`. Anchors on a quantitative axis become numbers.
 * @throws "Enter an anchor value." for a blank anchor, and "Use a numeric anchor
 * on a numeric axis." for text on a quantitative axis.
 */
export function annotationFrom(chart: ChartSpec, draft: AnnotationDraft, id: string): Annotation {
  if (draft.kind === 'text') {
    return {
      id,
      type: 'text',
      x: anchorOf(chart, 'x', draft.x),
      y: anchorOf(chart, 'y', draft.y),
      text: draft.text,
      responsive: false,
    };
  }
  return {
    id,
    type: 'refline',
    [draft.axis]: anchorOf(chart, draft.axis, draft[draft.axis]),
    label: draft.text,
    style: 'dashed',
    responsive: false,
  };
}

/** How the list names an annotation: its text, else its label, else its type. */
export function annotationLabel(annotation: Annotation): string {
  return annotation.type === 'text' ? annotation.text : (annotation.label ?? annotation.type);
}
