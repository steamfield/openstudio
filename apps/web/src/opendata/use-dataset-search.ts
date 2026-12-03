/**
 * The OpenData search on the new-chart screen and the stored key it sends. The vault is read and
 * written only here, through a dynamic import, so it stays out of the new-chart screen's bundle.
 */

import { useEffect, useRef, useState } from 'react';
import {
  type DatasetSummary,
  type DiscoverResult,
  type OpenDataClient,
  OpenDataError,
} from './client';
import { OPENDATA_EXPIRED_COPY, UNREACHABLE_COPY } from './copy';

/** How many datasets a search asks for and shows. */
const RESULT_LIMIT = 10;

/** Where the latest search stands, apart from the cards it left. */
export type SearchStatus =
  | { kind: 'idle' }
  | { kind: 'searching' }
  | { kind: 'found'; lastFreeSearch: boolean }
  | { kind: 'noMatch' }
  | { kind: 'signupRequired' }
  | { kind: 'failed'; message: string };

/** The cards on show and the search text that found them. */
interface ShownResults {
  question: string;
  datasets: DatasetSummary[];
}

/**
 * The stored OpenData key, or undefined when there is none. The vault is imported on demand so
 * it stays out of the new-chart screen's bundle, and it reads unavailable storage as no key.
 * @throws When the vault's chunk fails to load, or on an unexpected vault failure.
 */
async function readOpenDataKey(): Promise<string | undefined> {
  const { getOpenDataKey } = await import('../assistant/keys/vault');
  return (await getOpenDataKey())?.key;
}

/**
 * Forgets the stored OpenData key after OpenData rejected it. A failure is logged and not
 * rethrown: the author still learns the connection expired, which is what they can act on.
 */
async function forgetRejectedKey(): Promise<void> {
  try {
    const { forgetOpenDataKey } = await import('../assistant/keys/vault');
    await forgetOpenDataKey();
  } catch (cause) {
    console.error('Could not forget the rejected OpenData key.', {
      errorClass: cause instanceof Error ? cause.name : typeof cause,
    });
  }
}

/** Whether a search failed because OpenData rejected the key it was sent with. */
function isRejectedKey(cause: unknown, searchedWithKey: boolean): boolean {
  return searchedWithKey && cause instanceof OpenDataError && cause.kind === 'auth';
}

/** The status a finished search shows; the last-free note only applies to anonymous searches. */
function foundStatus(found: DiscoverResult, searchedWithKey: boolean): SearchStatus {
  if (found.datasets.length === 0) return { kind: 'noMatch' };
  return { kind: 'found', lastFreeSearch: !searchedWithKey && found.remaining === 1 };
}

/** The status a failed search shows: OpenData's own words where they help the author. */
function failureStatus(cause: unknown): SearchStatus {
  if (!(cause instanceof OpenDataError)) return { kind: 'failed', message: UNREACHABLE_COPY };
  if (cause.kind === 'signupRequired') return { kind: 'signupRequired' };
  if (cause.kind === 'network' || cause.kind === 'unavailable')
    return { kind: 'failed', message: UNREACHABLE_COPY };
  return { kind: 'failed', message: cause.message };
}

/**
 * The stored OpenData key, or undefined when there is none or the vault can't be read. A search
 * works without a key, so a vault failure (such as its chunk missing after a redeploy) is logged
 * and the search goes out anonymously.
 */
async function keyForSearch(): Promise<string | undefined> {
  try {
    return await readOpenDataKey();
  } catch (cause) {
    console.error('Could not read the stored OpenData key; searching without it.', {
      errorClass: cause instanceof Error ? cause.name : typeof cause,
    });
    return undefined;
  }
}

/**
 * Whether an OpenData key is stored, or undefined while the vault is read, and a setter for when
 * the key is forgotten.
 */
function useHasOpenDataKey() {
  const [hasKey, setHasKey] = useState<boolean>();
  useEffect(() => {
    let mounted = true;
    void keyForSearch().then((key) => {
      if (mounted) setHasKey(key !== undefined);
    });
    return () => {
      mounted = false;
    };
  }, []);
  return [hasKey, setHasKey] as const;
}

/**
 * Runs searches against `client` and tracks whether a key is stored. A new search aborts the one
 * in flight, so only the latest answer is shown; leaving the page aborts it too. A failed search
 * keeps the earlier cards. A stored key OpenData rejects is forgotten, so the next search goes
 * out anonymously; the failed search is not retried.
 */
export function useDatasetSearch(client: OpenDataClient) {
  const [hasKey, setHasKey] = useHasOpenDataKey();
  const [status, setStatus] = useState<SearchStatus>({ kind: 'idle' });
  const [shown, setShown] = useState<ShownResults>({ question: '', datasets: [] });
  const inFlight = useRef<AbortController | null>(null);
  const lastQuestion = useRef('');
  useEffect(() => () => inFlight.current?.abort(), []);

  async function search(text: string) {
    const question = text.trim();
    if (!question) return;
    lastQuestion.current = question;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setStatus({ kind: 'searching' });
    const key = await keyForSearch();
    try {
      const found = await client.discover([question], {
        ...(key ? { key } : {}),
        limitPerQuery: RESULT_LIMIT,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setShown({ question, datasets: found.datasets.slice(0, RESULT_LIMIT) });
      setStatus(foundStatus(found, key !== undefined));
    } catch (cause) {
      // A superseded search ends in its abort error, which is expected and not shown.
      if (controller.signal.aborted) return;
      if (isRejectedKey(cause, key !== undefined)) {
        await forgetRejectedKey();
        setHasKey(false);
        if (!controller.signal.aborted)
          setStatus({ kind: 'failed', message: OPENDATA_EXPIRED_COPY });
        return;
      }
      if (!(cause instanceof OpenDataError))
        console.error('OpenData search failed.', {
          errorClass: cause instanceof Error ? cause.name : typeof cause,
        });
      setStatus(failureStatus(cause));
    }
  }

  function reset() {
    inFlight.current?.abort();
    lastQuestion.current = '';
    setShown({ question: '', datasets: [] });
    setStatus({ kind: 'idle' });
  }

  return { hasKey, status, shown, search, reset, lastQuestion, connected: () => setHasKey(true) };
}
