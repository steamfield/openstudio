import type { StudioProject } from '../project';
import type { OperationCall, OperationContext, OperationResult } from './types';

/**
 * Running operations: lookup in the registry, input parsing, the pure run, and
 * the same validation a commit does (project size, supported type, the
 * engine's `validateSpec`). Never throws to a control; every failure is an
 * `{ ok: false }` result.
 */

/**
 * The project after `call`, with the operation's label, or why it did not apply:
 * `unknown` (no such operation), `input` (naming the field), `refused` (the
 * operation's sentence) or `invalid` (the engine's messages joined, or the
 * project-size or unsupported-type message). Never mutates `project`.
 */
export function applyOperation(
  _project: StudioProject,
  _call: OperationCall,
  _context: OperationContext,
): OperationResult {
  throw new Error('not implemented');
}

/**
 * The project after every call in order, as one change labelled `label` or the
 * first call's label; all or nothing, so the first failure is the result and
 * no partial project is returned.
 */
export function applyOperations(
  _project: StudioProject,
  _calls: readonly OperationCall[],
  _context: OperationContext,
  _label?: string,
): OperationResult {
  throw new Error('not implemented');
}
