/** The chart part and observation selection the editor starts from and returns to. */
import type { ReaderSelection } from '@opendata-ai/openchart-core';
import { type ChartRef, elementFromRef, formatRef } from '@openstudio/core/chart-ref';
import { chartOf, type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import type { ActionReducers } from './state';

/** No observation previewed or pinned. @throws Never. */
export const EMPTY_SELECTION: ReaderSelection = { preview: null, pinned: [], announcement: '' };

/** Compares stable part identities, including no selection. @throws Never. */
export function samePart(a: ChartRef | null, b: ChartRef | null): boolean {
  return a === null || b === null ? a === b : formatRef(a) === formatRef(b);
}
/** Keeps only a part that still names something in the restored document. */
export function partAfterHistory(part: ChartRef | null, spec: SupportedSpec): ChartRef | null {
  if (!part) return null;
  if (part.kind === 'column')
    return tableOf(spec)?.columns.some((column) => column.key === part.field) ? part : null;
  if (part.kind === 'axis') return chartOf(spec)?.encoding[part.axis] ? part : null;
  if (part.kind === 'series') {
    const chart = chartOf(spec);
    const color = chart?.encoding.color;
    const field = color && 'field' in color ? color.field : undefined;
    return typeof field === 'string' && chart?.data.some((row) => String(row[field]) === part.name)
      ? part
      : null;
  }
  if (part.kind === 'legend') return chartOf(spec)?.encoding.color ? part : null;
  if (part.kind === 'chrome') return spec.chrome?.[part.key] !== undefined ? part : null;
  return elementFromRef(part, spec) ? part : null;
}

/** Selection changes preserve identity when the observable selection is unchanged. @throws Never. */
export const partReducers = {
  partSelected: (state, { part, field }) => {
    const same = samePart(state.selectedPart, part);
    // A selection echoed by the renderer must not cancel an unhandled focus request.
    if (same && !field) return state;
    return {
      ...state,
      selectedPart: part,
      focusRequest: field ? { key: crypto.randomUUID(), field } : null,
    };
  },
  markSelected: (state, { mark }) =>
    mark?.field === state.selectedMark?.field && mark?.category === state.selectedMark?.category
      ? state
      : { ...state, selectedMark: mark },
  partDeselected: (state, { part }) =>
    samePart(state.selectedPart, part)
      ? { ...state, selectedPart: null, focusRequest: null }
      : state,
} satisfies Partial<ActionReducers>;
