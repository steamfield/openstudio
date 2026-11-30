/** The chart part and observation selection the editor starts from and returns to. */
import type { ReaderSelection } from '@opendata-ai/openchart-core';
import { type ChartRef, formatRef } from '@openstudio/core/chart-ref';
import type { ActionReducers } from './state';

/** No observation previewed or pinned. @throws Never. */
export const EMPTY_SELECTION: ReaderSelection = { preview: null, pinned: [], announcement: '' };

/** Compares stable part identities, including no selection. @throws Never. */
export function samePart(a: ChartRef | null, b: ChartRef | null): boolean {
  return a === null || b === null ? a === b : formatRef(a) === formatRef(b);
}
/** Selection changes preserve identity when the observable selection is unchanged. @throws Never. */
export const partReducers = {
  partSelected: (state, { part }) =>
    samePart(state.selectedPart, part) ? state : { ...state, selectedPart: part },
  partDeselected: (state, { part }) =>
    samePart(state.selectedPart, part) ? { ...state, selectedPart: null } : state,
} satisfies Partial<ActionReducers>;
