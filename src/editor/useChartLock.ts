/** React hook that binds a chart's edit lock to editor access state and saves. */

import type { Dispatch } from 'react';
import type { ChartSession } from '../charts/chart-session';
import type { EditorAction } from './state';

/** Controls exposed by {@link useChartLock} to the editor UI. */
export interface ChartLockHandle {
  /** Flushes the owning tab if possible, steals the chart lock, and becomes owner. */
  takeOver(): Promise<void>;
}

/**
 * Claims the Web Lock for `chartId`, dispatches lock loss and gain actions,
 * and flushes pending edits before another tab steals ownership.
 */
export function useChartLock(
  _chartId: string,
  _session: ChartSession | null,
  _dispatch: Dispatch<EditorAction>,
): ChartLockHandle {
  throw new Error('not implemented: useChartLock');
}
