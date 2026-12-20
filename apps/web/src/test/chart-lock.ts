/** Browser test helpers that play the other tab: holding a chart's lock and reading what it stored. */

import { onTestFinished } from 'vitest';
import { lockName } from '../charts/chart-lock-state';
import { openStore } from '../store/open-store';

/**
 * Holds the chart's Web Lock in the active library as another tab would, stealing it from this tab when
 * `steal` is set. Resolves once held, with a release that the test's end also runs.
 */
export async function holdChartLock(id: string, steal = false): Promise<() => Promise<void>> {
  const acquired = Promise.withResolvers<void>();
  const hold = Promise.withResolvers<void>();
  const done = navigator.locks
    .request(lockName(id), steal ? { steal: true } : {}, () => {
      acquired.resolve();
      return hold.promise;
    })
    .catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      throw error;
    });
  await acquired.promise;
  const release = async () => {
    hold.resolve();
    await done;
  };
  onTestFinished(release);
  return release;
}

/** The title the library store holds for chart `id`. */
export async function storedTitle(id: string): Promise<string | undefined> {
  const { store } = await openStore();
  return (await store.get(id))?.meta.title;
}
