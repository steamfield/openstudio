import {
  applyEditTransaction,
  type ChartSpec,
  type EditTransaction,
} from '@opendata-ai/openchart-core';

/** Persist direct edit transactions in VizSpec without mutating the source document. */
export function applyElementEdit(spec: ChartSpec, edit: EditTransaction): ChartSpec {
  const result = applyEditTransaction(spec, edit);
  if (!result.ok) throw new Error(result.error.reason);
  return result.spec;
}
