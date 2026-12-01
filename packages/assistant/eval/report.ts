/** Formats evaluation totals without including native messages, request bodies or projects. */
import type { ModelCaseResult } from './run-model-case';

/** Reportable metrics, including cases that failed before a project could be loaded. */
export type CaseReport = Omit<ModelCaseResult, 'project'>;

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Summarizes verdicts, successful-change latency, known cost, and every case failure. */
export function formatReport(cases: readonly CaseReport[]): string {
  const firstChange = median(
    cases.flatMap((entry) => (entry.firstChangeMs === null ? [] : [entry.firstChangeMs])),
  );
  const costKnown = cases.every((entry) => entry.costUsd !== null);
  const knownCost = cases.reduce((total, entry) => total + (entry.costUsd ?? 0), 0);
  return [
    `Success: ${cases.filter((entry) => entry.pass).length}/${cases.length}`,
    `Broken charts: ${cases.filter((entry) => entry.broken).length}/${cases.length}`,
    `Median time to first change: ${firstChange === null ? 'n/a' : `${firstChange.toFixed(1)} ms`}`,
    `Cost: ${costKnown ? `$${knownCost.toFixed(6)}` : `unavailable (reported subtotal $${knownCost.toFixed(6)})`}`,
    ...cases.flatMap((entry) =>
      entry.failures.map(
        (failure) =>
          `FAIL ${entry.name}: ${failure.startsWith(`${entry.name}: `) ? failure.slice(entry.name.length + 2) : failure}`,
      ),
    ),
  ].join('\n');
}
