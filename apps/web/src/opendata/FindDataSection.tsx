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
  REQUEST_DATASET_URL,
  SEARCH_SENT_COPY,
  SIGN_UP_URL,
  SIGNUP_REQUIRED_BODY,
  SIGNUP_REQUIRED_TITLE,
  UNREACHABLE_COPY,
} from './copy';
import { DatasetCard } from './DatasetCard';
import type { FindDataRequest } from './pending-chart';

/** Props for {@link FindDataSection}. */
export interface FindDataSectionProps {
  client: OpenDataClient;
  disabled: boolean;
  /** Starts a chart for the assistant from a result. */
  onBuild(request: FindDataRequest, dataset: DatasetSummary): void;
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
 * it stays out of the new-chart screen's bundle.
 * @throws KeyStorageError When the vault can't read its store.
 */
async function readOpenDataKey(): Promise<string | undefined> {
  const { getOpenDataKey } = await import('../assistant/keys/vault');
  return (await getOpenDataKey())?.key;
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
 * Whether an OpenData key is stored, or undefined while the vault is read. A vault that can't be
 * read counts as no key, so the privacy caption still shows.
 */
function useHasOpenDataKey(): boolean | undefined {
  const [hasKey, setHasKey] = useState<boolean>();
  useEffect(() => {
    let mounted = true;
    readOpenDataKey().then(
      (key) => {
        if (mounted) setHasKey(key !== undefined);
      },
      (cause: unknown) => {
        console.error('Could not read the stored OpenData key.', cause);
        if (mounted) setHasKey(false);
      },
    );
    return () => {
      mounted = false;
    };
  }, []);
  return hasKey;
}

/**
 * Runs searches against `client`. A new search aborts the one in flight, so only the latest
 * answer is shown; leaving the page aborts it too. A failed search keeps the earlier cards.
 */
function useDatasetSearch(client: OpenDataClient) {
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
    try {
      const key = await readOpenDataKey();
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
      if (!(cause instanceof OpenDataError)) console.error('OpenData search failed.', cause);
      setStatus(failureStatus(cause));
    }
  }

  return { status, shown, search };
}

/** The line or notice the latest search ended with, if any. */
function SearchOutcome({ status }: { status: SearchStatus }) {
  switch (status.kind) {
    case 'searching':
      return <p className="type-body text-muted">Searching</p>;
    case 'found':
      return status.lastFreeSearch ? (
        <p className="type-caption text-muted">{LAST_FREE_SEARCH_COPY}</p>
      ) : null;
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
  const hasKey = useHasOpenDataKey();
  const { status, shown, search } = useDatasetSearch(client);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void search(text);
  };
  const pasteTable = (event: ClipboardEvent) => {
    const pasted = event.clipboardData.getData('text/plain');
    if (!isPastedTable(pasted)) return;
    event.preventDefault();
    onTablePaste(pasted);
  };
  const searchExample = (example: string) => {
    setText(example);
    void search(example);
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
      <div aria-live="polite" aria-busy={status.kind === 'searching'} className="grid gap-3">
        <SearchOutcome status={status} />
        {shown.datasets.length > 0 && (
          <ul aria-label="Search results">
            {shown.datasets.map((dataset) => (
              <DatasetCard
                key={dataset.ref}
                dataset={dataset}
                disabled={disabled}
                onBuild={() => onBuild({ question: shown.question, dataset: dataset.ref }, dataset)}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
