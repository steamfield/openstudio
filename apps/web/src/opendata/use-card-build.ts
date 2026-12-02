/** The state of starting a chart from a search result card. */

import { useEffect, useRef, useState } from 'react';
import type { DatasetSummary } from './client';
import type { FindDataRequest } from './request';

/**
 * Starts a chart for the assistant from a result. Resolves with the sentence to show when the
 * chart couldn't be created, else undefined.
 */
export type BuildChart = (
  request: FindDataRequest,
  dataset: DatasetSummary,
) => Promise<string | undefined>;

/**
 * Starts charts from cards through `onBuild`, tracking which card is creating its chart and the
 * last failure, which a new build or search clears.
 */
export function useCardBuild(onBuild: BuildChart) {
  const [building, setBuilding] = useState<string>();
  const [failure, setFailure] = useState('');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function build(request: FindDataRequest, dataset: DatasetSummary) {
    setBuilding(dataset.ref);
    setFailure('');
    const message = await onBuild(request, dataset);
    // A chart that opened has left this page, so there is nothing left to update.
    if (!mounted.current) return;
    setBuilding(undefined);
    if (message) setFailure(message);
  }

  return { building, failure, build, clearFailure: () => setFailure('') };
}
