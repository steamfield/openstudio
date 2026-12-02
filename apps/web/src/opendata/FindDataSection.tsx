/** The "Find public data" section on the new-chart screen: search, results, and the search cap. */

import { type ClipboardEvent, type FormEvent, useId, useState } from 'react';
import { Button, Notice, TextField } from '../ui';
import type { OpenDataClient } from './client';
import {
  EXAMPLE_SEARCHES,
  LAST_FREE_SEARCH_COPY,
  NO_MATCH_COPY,
  REQUEST_DATASET_URL,
  SEARCH_SENT_COPY,
  SIGNUP_REQUIRED_BODY,
  SIGNUP_REQUIRED_TITLE,
} from './copy';
import { DatasetCard } from './DatasetCard';
import { type BuildChart, useCardBuild } from './use-card-build';
import { type SearchStatus, useDatasetSearch } from './use-dataset-search';
import { useConnectOpenData } from './useConnectOpenData';

/** Props for {@link FindDataSection}. */
export interface FindDataSectionProps {
  client: OpenDataClient;
  disabled: boolean;
  /** Starts a chart for the assistant from a result; see {@link BuildChart}. */
  onBuild: BuildChart;
  /** A table pasted into the search field, for the page's paste path. */
  onTablePaste(text: string): void;
}

/** Whether pasted text is a table (tab-separated cells over several lines) rather than a search. */
function isPastedTable(text: string): boolean {
  return text.includes('\t') && text.includes('\n');
}

/** "1 dataset found", "3 datasets found". */
function foundLine(count: number): string {
  return `${count} ${count === 1 ? 'dataset' : 'datasets'} found`;
}

/** The line or notice the latest search ended with, if any. */
function SearchOutcome({
  status,
  shownCount,
  connect,
  finishing,
}: {
  status: SearchStatus;
  shownCount: number;
  connect(): void;
  finishing: boolean;
}) {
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
            <Button isDisabled={finishing} onPress={connect}>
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
  const { hasKey, status, shown, search, lastQuestion, connected } = useDatasetSearch(client);
  const connect = useConnectOpenData({
    resume: { surface: 'search', question: lastQuestion.current },
    async onConnected(resume) {
      connected();
      const question = resume?.surface === 'search' ? resume.question : lastQuestion.current;
      setText(question);
      await search(question);
    },
    onReturn(resume) {
      if (resume.surface === 'search') setText(resume.question);
    },
  });
  const { building, failure, build, clearFailure } = useCardBuild(onBuild);
  const startSearch = (query: string) => {
    clearFailure();
    connect.clearStatus();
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
        <SearchOutcome
          finishing={connect.finishing}
          status={status}
          shownCount={shown.datasets.length}
          connect={() => void connect.start()}
        />
        {connect.finishing && <p className="type-body text-muted">Finishing OpenData connection</p>}
        {connect.waiting && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="type-body text-muted">Waiting for OpenData</p>
            <Button onPress={connect.cancel}>Cancel</Button>
          </div>
        )}
        {connect.blocked && (
          <Button onPress={() => void connect.sameTab()}>Connect in this tab</Button>
        )}
        {connect.notice && <p className="type-body text-muted">{connect.notice}</p>}
        {connect.error && <Notice tone="danger" title={connect.error} isLive={false} />}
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
