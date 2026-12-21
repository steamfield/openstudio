/**
 * The `canvas.edit` call for an edit OpenChart reports on a drawn chart: aimed
 * at the part the edit names, with a fresh id for a note the edit appends.
 * The editor's canvas and the landing site's annotate demo both record a
 * canvas edit through this, so Undo names it the same way in both.
 */
import type { EditTransaction, ElementRef } from '@opendata-ai/openchart-core';
import { type ChartRef, formatRef, refFromElement } from './chart-ref';
import { ANNOTATION_APPEND_PATH, annotationEditChart, appendsAnnotation } from './edit';
import type { TypedOperationCall } from './operations/registry';
import { chartOf, type SupportedSpec } from './spec-kind';

/** The `canvas.edit` call, typed so the editor's controls can run it. */
export type CanvasEditCall = Extract<TypedOperationCall, { name: 'canvas.edit' }>;

/** The call to run, the part it targets, and whether the base inspector can select a newly added note. */
export type CanvasEdit = { call: CanvasEditCall; target: ChartRef; appendedToBase: boolean };

/**
 * The `canvas.edit` call for `transaction`, reported on `element` of the
 * chart drawn from `spec`. A note the edit appends gets the id `newId` returns;
 * `newId` is called only then. Null when the element has no unique reference,
 * such as a note without an id, so there is nothing to aim the edit at.
 * @throws Never.
 */
export function canvasEditCall(
  spec: SupportedSpec,
  element: ElementRef,
  transaction: EditTransaction,
  newId: () => string,
): CanvasEdit | null {
  const appended = element.type === 'annotation' && appendsAnnotation(element.path);
  const chart = chartOf(spec);
  const source =
    chart && element.type === 'annotation' && element.path
      ? annotationEditChart(chart, element.path)
      : spec;
  const target: ChartRef | null = appended
    ? { kind: 'annotation', id: newId() }
    : refFromElement(element, source);
  if (!target) return null;
  return {
    call: { name: 'canvas.edit', input: { target: formatRef(target), transaction } },
    target,
    appendedToBase: appended && element.path === ANNOTATION_APPEND_PATH,
  };
}
