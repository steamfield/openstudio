/**
 * Kept apart from `sequence.ts`, which needs the whole render report: the mount shows this text, and
 * every embed downloads what the mount imports.
 */
import type { SequenceDiagnostic } from '@opendata-ai/openchart-core';

/** Keep the engine's field and remedy together for the editor and operation errors. */
export function sequenceProblem(d: SequenceDiagnostic): string {
  return [d.stepId, d.path, d.message, d.suggestion].filter(Boolean).join(' · ');
}
