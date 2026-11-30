import type { ReaderSelection } from '@opendata-ai/openchart-core';
import { type ChartRef, formatRef } from '../../core/chart-ref';
import type { ActionReducers } from './state';

/** The chart selection the editor starts from and returns to. */

/** No observation previewed or pinned. */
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
  placementReported: (state, { ids }) =>
    state.unplaced.length === ids.length && state.unplaced.every((id, index) => id === ids[index])
      ? state
      : { ...state, unplaced: ids },
} satisfies Partial<ActionReducers>;
