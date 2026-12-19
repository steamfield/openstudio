/** A selection and its reversible results, independent of the visible window. */

import type { StoreLocation } from '@openstudio/library/location';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';

export interface BatchResult {
  message: string;
  failed: string[];
  undo?: () => Promise<BatchResult>;
}
export type BatchAction =
  { kind: 'move'; projectId: string | null } | { kind: 'delete' | 'restore' | 'purge' };

export async function actOnCharts(
  _store: ChartStore,
  _location: StoreLocation,
  _charts: readonly ChartMeta[],
  _action: BatchAction,
): Promise<BatchResult> {
  throw new Error('not implemented');
}
