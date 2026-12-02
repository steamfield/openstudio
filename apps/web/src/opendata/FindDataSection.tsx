/** The "Find public data" section on the new-chart screen: search, results, and the search cap. */

import { type ClipboardEvent, type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Button, Notice, TextField } from '../ui';
import {
  type DatasetSummary,
  type DiscoverResult,
  type OpenDataClient,
  OpenDataError,
} from './client';
import {
  EXAMPLE_SEARCHES,
  LAST_FREE_SEARCH_COPY,
  NO_MATCH_COPY,
  OPENDATA_EXPIRED_COPY,
  REQUEST_DATASET_URL,
  SEARCH_SENT_COPY,
  SIGN_UP_URL,
  SIGNUP_REQUIRED_BODY,
  SIGNUP_REQUIRED_TITLE,
  UNREACHABLE_COPY,
} from './copy';
import { DatasetCard } from './DatasetCard';
import type { FindDataRequest } from './request';

/** Props for {@link FindDataSection}. */
export interface FindDataSectionProps {
  client: OpenDataClient;
  disabled: boolean;
  /**
   * Starts a chart for the assistant from a result. Resolves with the sentence to show when the
   * chart couldn't be created, else undefined.
   */
  onBuild(request: FindDataRequest, dataset: DatasetSummary): Promise<string | undefined>;
  /** A table pasted into the search field, for the page's paste path. */
  onTablePaste(text: string): void;
}

/** How many datasets a search asks for and shows. */
const RESULT_LIMIT = 3;

/** Where the latest search stands, apart from the cards it left. */
type SearchStatus =
  | { kind: 'idle' }
  | { kind: 'searching' }
  | { kind: 'found'; lastFreeSearch: boolean }
  | { kind: 'noMatch' }
  | { kind: 'signupRequired'; signupUrl: string }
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
    console.error('Could not forget the rejected OpenData key.', cause);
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
  if (cause.kind === 'signupRequired')
    return { kind: 'signupRequired', signupUrl: cause.signupUrl ?? SIGN_UP_URL };
  if (cause.kind === 'network' || cause.kind === 'unavailable')
    return { kind: 'failed', message: UNREACHABLE_COPY };
  return { kind: 'failed', message: cause.message };
}

/** Whether pasted text is a table (tab-separated cells over several lines) rather than a search. */
function isPastedTable(text: string): boolean {
  return text.includes('\t') && text.includes('\n');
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
    console.error('Could not read the stored OpenData key; searching without it.', cause);
    return undefined;
  }
}

/** "1 dataset found", "3 datasets found". */
function foundLine(count: number): string {
  return `${count} ${count === 1 ? 'dataset' : 'datasets'} found`;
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
 * Starts charts from cards through `onBuild`, tracking which card is creating its chart and the
 * last failure, which a new build or search clears.
 */
function useCardBuild(onBuild: FindDataSectionProps['onBuild']) {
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

/**
 * Runs searches against `client` and tracks whether a key is stored. A new search aborts the one
 * in flight, so only the latest answer is shown; leaving the page aborts it too. A failed search
 * keeps the earlier cards. A stored key OpenData rejects is forgotten, so the next search goes
 * out anonymously; the failed search is not retried.
 */
function useDatasetSearch(client: OpenDataClient) {
  const [hasKey, setHasKey] = useHasOpenDataKey();
  const [status, setStatus] = useState<SearchStatus>({ kind: 'idle' });
  const [shown, setShown] = useState<ShownResults>({ question: '', datasets: [] });
  const inFlight = useRef<AbortController | null>(null);
  useEffect(() => () => inFlight.current?.abort(), []);

  async function search(text: string) {
    const question = text.trim();
    if (!question) return;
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
      if (!(cause instanceof OpenDataError)) console.error('OpenData search failed.', cause);
      setStatus(failureStatus(cause));
    }
  }

  return { hasKey, status, shown, search };
}

/** The line or notice the latest search ended with, if any. */
function SearchOutcome({ status, shownCount }: { status: SearchStatus; shownCount: number }) {
  switch (status.kind) {
    case 'searching':
      return <p className="type-body text-muted">Searching</p>;
    case 'found':
      return (
        <>
          <p className="type-body text-ink-2">{foundLine(shownCount)}</p>
          {status.lastFreeSearch && (
            <p className="type-caption text-muted">{LAST_FREE_SEARCH_COPY}</p>
          )}
        </>
      );
    case 'noMatch':
      return (
        <div className="grid justify-items-start gap-1">
          <p className="type-body text-ink-2">{NO_MATCH_COPY}</p>
          <Button
            variant="text"
            href={REQUEST_DATASET_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            Request this dataset
          </Button>
        </div>
      );
    case 'signupRequired':
      return (
        <Notice
          title={SIGNUP_REQUIRED_TITLE}
          isLive={false}
          actions={
            <Button href={status.signupUrl} target="_blank" rel="noopener noreferrer">
              Sign up free
            </Button>
          }
        >
          {SIGNUP_REQUIRED_BODY}
        </Notice>
      );
    case 'failed':
      return <p className="type-body text-ink-2">{status.message}</p>;
    case 'idle':
      return null;
  }
}

/** Renders the search section. */
export function FindDataSection({ client, disabled, onBuild, onTablePaste }: FindDataSectionProps) {
  const headingId = useId();
  const [text, setText] = useState('');
  const { hasKey, status, shown, search } = useDatasetSearch(client);
  const { building, failure, build, clearFailure } = useCardBuild(onBuild);
  const startSearch = (query: string) => {
    clearFailure();
    void search(query);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    startSearch(text);
  };
  const pasteTable = (event: ClipboardEvent) => {
    const pasted = event.clipboardData.getData('text/plain');
    if (!isPastedTable(pasted)) return;
    event.preventDefault();
    onTablePaste(pasted);
  };
  const searchExample = (example: string) => {
    setText(example);
    startSearch(example);
  };

  return (
    <section aria-labelledby={headingId} className="grid gap-3">
      <h2 id={headingId} className="type-body-strong border-b border-line-strong pb-2">
        Find public data
      </h2>
      <form className="flex gap-2" onSubmit={submit} onPaste={pasteTable}>
        <TextField
          label="Search public data"
          placeholder="How has rent changed in each state since 2015?"
          value={text}
          onChange={setText}
          isDisabled={disabled}
        />
        <Button type="submit" isDisabled={disabled || !text.trim()}>
          Search
        </Button>
      </form>
      {hasKey === false && <p className="type-caption text-muted">{SEARCH_SENT_COPY}</p>}
      <div className="flex flex-wrap gap-2">
        {EXAMPLE_SEARCHES.map((example) => (
          <Button
            key={example}
            variant="ghost"
            isDisabled={disabled}
            onPress={() => searchExample(example)}
          >
            {example}
          </Button>
        ))}
      </div>
      {/* The live region holds only the outcome, so a screen reader doesn't read every card. */}
      <output
        aria-live="polite"
        aria-label="Search status"
        aria-busy={status.kind === 'searching'}
        className="grid gap-3"
      >
        <SearchOutcome status={status} shownCount={shown.datasets.length} />
      </output>
      {shown.datasets.length > 0 && (
        <ul aria-label="Search results">
          {shown.datasets.map((dataset) => (
            <DatasetCard
              key={dataset.ref}
              dataset={dataset}
              disabled={disabled}
              pending={building === dataset.ref}
              onBuild={() =>
                void build(
                  { question: shown.question, dataset: dataset.ref, summary: dataset },
                  dataset,
                )
              }
            />
          ))}
        </ul>
      )}
      {failure && (
        <Notice tone="danger" title="Could not create the chart">
          {failure}
        </Notice>
      )}
    </section>
  );
}
