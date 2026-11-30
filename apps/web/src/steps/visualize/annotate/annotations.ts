/** Annotation choices and labels for the inspector. */
import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import { deriveChartType } from '@openstudio/core/chart-type';
import { chartTypeMetadata } from '@openstudio/core/chart-types/metadata';
import type { AnnotationDraft } from '@openstudio/core/operations/annotate';
import { anchorText, noteAxes } from '@openstudio/core/operations/annotation-input';
import type { SegmentedOption } from '../../../ui';

/** The inspector's annotation draft. @throws Never. */
export type { AnnotationDraft } from '@openstudio/core/operations/annotate';

/** The kinds of note an author can add. @throws Never. */
export const ANNOTATION_KIND_OPTIONS: readonly SegmentedOption<AnnotationDraft['kind']>[] = [
  { value: 'text', label: 'Text' },
  { value: 'range', label: 'Range' },
  { value: 'refline', label: 'Line' },
];

/** The type words shown beside a note. @throws Never. */
export const TYPE_WORDS = { text: 'Text', range: 'Range', refline: 'Line' };

/** Chooses the continuous axis for a placement tool, preferring x. @throws Never. */
export function placementAxis(chart: ChartSpec): 'x' | 'y' | null {
  for (const axis of ['x', 'y'] as const)
    if (['temporal', 'quantitative'].includes(chart.encoding[axis]?.type ?? '')) return axis;
  return null;
}

/** Names the horizontal scale in the placement hint. @throws Never. */
export function placementWords(chart: ChartSpec): 'years' | 'chart' {
  return chart.encoding.x?.type === 'temporal' ? 'years' : 'chart';
}

/** Names a note by its text, label or first anchor. @throws Never. */
export function annotationLabel(note: Annotation): string {
  if (note.type === 'text') return note.text;
  if (note.label) return note.label;
  const anchor = note.type === 'range' ? (note.x1 ?? note.y1) : (note.x ?? note.y);
  return anchor === undefined ? '' : anchorText(anchor);
}

/** Explains why a chart cannot anchor the named note tools. @throws Never. */
export function rangeLineReason(
  spec: ChartSpec,
  tools: 'range-line' | 'all' = 'range-line',
): string | undefined {
  const axes = noteAxes(spec);
  if (tools === 'range-line' && axes.line && axes.range) return undefined;
  const name = chartTypeMetadata(deriveChartType(spec))?.name.toLowerCase() ?? 'chart';
  const article = /^[aeiou]/.test(name) ? 'an' : 'a';
  return tools === 'all'
    ? `Notes need an axis to anchor to, and ${article} ${name} has none.`
    : `Range and Line need an axis of numbers or dates, and ${article} ${name} has none. Text notes still work.`;
}
