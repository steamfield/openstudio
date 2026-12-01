import type { OperationCall, OperationName } from '../operations/types';
import type { StudioProject } from '../project';
import type { ComputeResult } from './compute';

/**
 * Honest-number checks for assistant-drafted text: every figure stated in
 * prose must match a value in the chart's data or a `compute_rows` result
 * from the same reply.
 */

/** Data sources against which drafted numbers are verified. */
export interface FigureSource {
  project: StudioProject;
  computed: readonly ComputeResult[];
}

/** Result of checking drafted text or a drafting operation call for unsupported figures. */
export type FigureCheck = { ok: true } | { ok: false; figure: string; message: string };

/**
 * Checks that every number stated in `text` matches a value in `source` within
 * the column's display precision.
 * @throws {Error} Never for a valid source.
 */
export function checkFigures(_text: string, _source: FigureSource): FigureCheck {
  throw new Error('not implemented');
}

/** Exposed operations whose input carries reader-facing prose checked before apply. */
export const DRAFTING_OPERATIONS: readonly OperationName[] = [];

/**
 * Checks prose fields in `call` when `call.name` is in `DRAFTING_OPERATIONS`;
 * returns `{ ok: true }` for non-drafting calls.
 * @throws {Error} Never for a valid source.
 */
export function checkDraftingCall(_call: OperationCall, _source: FigureSource): FigureCheck {
  throw new Error('not implemented');
}
