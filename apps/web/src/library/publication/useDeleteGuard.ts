/**
 * Stops a deletion from the accounts library while any chart in it is live. It asks the server
 * for the live list at the moment of deleting, so a chart published in another tab is caught too,
 * and deletes nothing until every chosen chart is unpublished.
 */
import type { ChartMeta } from '@openstudio/library/types';
import { useState } from 'react';
import type { AccountsApi } from '../../accounts/api';
import { useChartStore } from '../../app/StoreProvider';
import { libraryFailureDetail } from '../../charts/library-failure';
import { type LiveChart, liveAmong, liveById } from './publication-state';

/** A deletion waiting on the live check, refused by it, or failed to check. */
export type DeleteGuardState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'failed'; message: string; retry: () => void }
  | { kind: 'blocked'; live: LiveChart[]; total: number; proceed: () => void };

/** Runs `remove` only when none of `charts` is live; otherwise holds it behind the dialog. */
export function useDeleteGuard(api: AccountsApi | null) {
  const { location } = useChartStore();
  const [state, setState] = useState<DeleteGuardState>({ kind: 'idle' });
  /** Resolves true when `remove` ran, false when the dialog or a failed check holds it back. */
  async function guard(charts: readonly ChartMeta[], remove: () => unknown): Promise<boolean> {
    if (!api || !charts.length) {
      void remove();
      return true;
    }
    setState({ kind: 'checking' });
    try {
      const { charts: summaries } = await api.publishing.list();
      const live = liveAmong(charts, liveById(summaries));
      if (!live.length) {
        setState({ kind: 'idle' });
        void remove();
        return true;
      }
      const proceed = () => {
        setState({ kind: 'idle' });
        void remove();
      };
      setState({ kind: 'blocked', live, total: charts.length, proceed });
      return false;
    } catch (cause) {
      console.error('Could not check which charts are published before deleting.', cause);
      setState({
        kind: 'failed',
        message: `Nothing was deleted. ${libraryFailureDetail(cause, location)}`,
        retry: () => void guard(charts, remove),
      });
      return false;
    }
  }
  return { state, guard, dismiss: () => setState({ kind: 'idle' }) };
}

/** What {@link useDeleteGuard} gives the library screen. */
export type DeleteGuard = ReturnType<typeof useDeleteGuard>;
