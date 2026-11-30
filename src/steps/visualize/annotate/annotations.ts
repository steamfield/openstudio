/** Annotation choices and labels for the inspector. */
import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import { deriveChartType } from '../../../core/chart-type';
import { chartTypeDef } from '../../../core/chart-types/registry';
import type { AnnotationDraft } from '../../../core/operations/annotate';
import { anchorText, noteAxes } from '../../../core/operations/annotation-input';
import type { SegmentedOption } from '../../../ui';

/** The inspector's annotation draft. @throws Never. */
export type { AnnotationDraft } from '../../../core/operations/annotate';

/** The kinds of note an author can add. @throws Never. */
export const ANNOTATION_KIND_OPTIONS: readonly SegmentedOption<AnnotationDraft['kind']>[] = [
  { value: 'text', label: 'Text' },
  { value: 'range', label: 'Range' },
  { value: 'refline', label: 'Line' },
];

/** The type words shown beside a note. @throws Never. */
export const TYPE_WORDS = { text: 'Text', range: 'Range', refline: 'Line' };

/** Chooses the continuous axis for a placement tool. @throws {Error} Until the placement lane implements it. */
export function placementAxis(_chart: ChartSpec, _type: 'range' | 'refline'): 'x' | 'y' | null {
  throw new Error('not implemented');
}

/** Names the horizontal scale in the placement hint. @throws {Error} Until the placement lane implements it. */
export function placementWords(_chart: ChartSpec): 'years' | 'chart' {
  throw new Error('not implemented');
}

/** Names a note by its text, label or first anchor. @throws Never. */
export function annotationLabel(note: Annotation): string {
  if (note.type === 'text') return note.text;
  if (note.label) return note.label;
  const anchor = note.type === 'range' ? (note.x1 ?? note.y1) : (note.x ?? note.y);
  return anchor === undefined ? '' : anchorText(anchor);
}

/** Explains why a chart cannot anchor a range or line. @throws Never. */
export function rangeLineReason(spec: ChartSpec): string | undefined {
  const axes = noteAxes(spec);
  if (axes.line && axes.range) return undefined;
  const name = chartTypeDef(deriveChartType(spec))?.name.toLowerCase() ?? 'chart';
  return `Range and Line need an axis of numbers or dates, and a ${name} has none. Text notes still work.`;
}
