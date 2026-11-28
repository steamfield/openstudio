import type { OperationCall } from '../operations/types';

/** A fixture and operation sequence with the refusal or output it should produce. */
export interface EvaluationCase {
  name: string;
  project: string;
  operations: readonly OperationCall[];
  expect: { refused: string } | { pointers: Record<string, unknown> } | { project: string };
}

/** A pass, the first differing pointer, or a failure message. */
export type EvaluationResult =
  | { pass: true }
  | { pass: false; pointer: string; expected: unknown; actual: unknown }
  | { pass: false; message: string };

/** Evaluates a case using fixture text supplied by the caller. */
export function runEvaluationCase(
  _testCase: EvaluationCase,
  _load: (file: string) => string,
): EvaluationResult {
  throw new Error('not implemented: runEvaluationCase');
}
