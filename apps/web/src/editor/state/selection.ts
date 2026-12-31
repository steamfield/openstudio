/** The chart part and observation selection the editor starts from and returns to. */
import type { ReaderSelection } from '@opendata-ai/openchart-core';
import { type ChartRef, elementFromRef, formatRef } from '@openstudio/core/chart-ref';
import { onlyLineField } from '@openstudio/core/chart-types/shape';
import { categoryField, exactColors } from '@openstudio/core/series-style';
import { chartOf, type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import type { ActionReducers, EditorState } from './state';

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
    if (chart && onlyLineField(chart) === part.name) return part;
    const color = chart?.encoding.color;
    const field =
      color && 'field' in color
        ? color.field
        : chart && exactColors(chart)
          ? categoryField(chart)
          : undefined;
    return typeof field === 'string' &&
      chart?.data.some((row) => String(row[field] ?? '') === part.name)
      ? part
      : null;
  }
  if (part.kind === 'legend') return chartOf(spec)?.encoding.color ? part : null;
  if (part.kind === 'chrome') return spec.chrome?.[part.key] !== undefined ? part : null;
  return elementFromRef(part, spec) ? part : null;
}

/**
 * Keeps a vanished reference visible for removal or a local refusal. Undo can restore it.
 */
export function targetAfterEdit(
  target: EditorState['requestTarget'],
  spec: SupportedSpec,
): EditorState['requestTarget'] {
  if (!target) return null;
  const ref = target.kind === 'missing' ? target.ref : target;
  return partAfterHistory(ref, spec) ?? { kind: 'missing', ref };
}

function targetsPart(state: EditorState, part: ChartRef): boolean {
  return state.requestTarget?.kind !== 'missing' && samePart(state.requestTarget, part);
}

/** Selection changes preserve identity when the observable selection is unchanged. @throws Never. */
export const partReducers = {
  partSelected: (state, { part, field }) => {
    const same = samePart(state.selectedPart, part);
    if (same && targetsPart(state, part) && !field && state.focusRequest === null) return state;
    return {
      ...state,
      selectedPart: part,
      requestTarget: part,
      focusRequest: !same && field ? { key: crypto.randomUUID(), field } : null,
    };
  },
  markSelected: (state, { mark }) => {
    // Pressing a bar is the author selecting again, so it replaces a selection the edit removed.
    const replaces = mark !== null && state.requestTarget?.kind === 'missing';
    if (
      !replaces &&
      mark?.field === state.selectedMark?.field &&
      mark?.category === state.selectedMark?.category
    )
      return state;
    return {
      ...state,
      selectedMark: mark,
      requestTarget: replaces ? null : state.requestTarget,
    };
  },
  partDeselected: (state, { part }) =>
    samePart(state.selectedPart, part)
      ? {
          ...state,
          selectedPart: null,
          requestTarget: targetsPart(state, part) ? null : state.requestTarget,
          focusRequest: null,
        }
      : state,
} satisfies Partial<ActionReducers>;
