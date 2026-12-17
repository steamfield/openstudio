/** Creates a chart from a built project and opens it on Data, for the new-chart screens. */

import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import type { StudioProject } from '@openstudio/core/project';
import { useEffect, useRef, useState } from 'react';
import { chartHash } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import { createChart } from '../charts/library-actions';
import { libraryFailureDetail } from '../charts/library-failure';
import { keepOpeningSearch } from '../opendata/pending-owner';
import { FIND_DATA_STATE_KEY } from '../opendata/request';

/** Whether `cause` is a refusal of the author's file or text, with a message written to be shown. */
export function isRefusal(cause: unknown): cause is Error {
  return (
    cause instanceof ProjectFormatError ||
    cause instanceof ImportRefusedError ||
    cause instanceof SyntaxError
  );
}

/** Saves new charts one at a time and reports the pending state and the last failure. */
export function useStartChart() {
  const { store, unavailableReason, location: storeLocation, pendingOwner } = useChartStore();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const saving = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  /**
   * Creates and opens the chart `buildProject` resolves with; null means the author backed out.
   * Reads opening options after building the project so file refusals use the same notice.
   * `historyState` is merged into the opened chart's history entry, for the editor to read.
   * Resolves with the failure sentence when the chart couldn't be created, else undefined.
   */
  async function start(
    buildProject: () => StudioProject | Promise<StudioProject | null>,
    options: {
      firstSuggestion: boolean;
      historyState?: Record<string, unknown>;
    },
  ): Promise<string | undefined> {
    if (saving.current) return undefined;
    saving.current = true;
    setPending(true);
    setFailure('');
    const startingHash = location.hash;
    const isCurrent = () => active.current && location.hash === startingHash;
    try {
      const project = await buildProject();
      if (!project || !isCurrent()) return undefined;
      const chart = await createChart(store, project, Date.now(), storeLocation);
      if (isCurrent()) {
        keepOpeningSearch(
          pendingOwner,
          chart.id,
          project,
          options.historyState?.[FIND_DATA_STATE_KEY],
        );
        location.hash = chartHash(chart.id, { name: 'data' });
        // The hash change starts a new history entry, so its state is set only after it.
        const openingState = {
          ...(options.firstSuggestion ? { firstSuggestion: true } : {}),
          ...options.historyState,
        };
        if (Object.keys(openingState).length > 0)
          history.replaceState({ ...history.state, ...openingState }, '');
      }
      return undefined;
    } catch (cause) {
      const refusal = isRefusal(cause);
      // A refused file is the author's to fix; only store and unexpected failures are logged.
      if (!refusal) console.error('Could not create the chart.', cause);
      const message = refusal ? cause.message : libraryFailureDetail(cause, storeLocation);
      if (isCurrent()) setFailure(message);
      return message;
    } finally {
      saving.current = false;
      if (active.current) setPending(false);
    }
  }

  return { unavailableReason, start, pending, failure, clearFailure: () => setFailure('') };
}
