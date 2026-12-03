/** The public-data search page at `#/new/find`: results beside the selected dataset's detail. */

import { isJsonDocument, newChartFromText } from '@openstudio/core/new-chart';
import { type ClipboardEvent, type FormEvent, useEffect, useEffectEvent, useState } from 'react';
import { ListBox } from 'react-aria-components';
import { formatAppRoute, STEP_LABELS } from '../app/routes';
import { useThemeStore } from '../app/StoreProvider';
import { LibraryTopBar } from '../library/LibraryTopBar';
import { useStartChart } from '../library/use-start-chart';
import { isTextEntry } from '../shared/text-entry';
import { defaultTheme } from '../themes/theme-library';
import { Button, Notice, TextField } from '../ui';
import { createOpenDataClient, type DatasetSummary } from './client';
import {
  EXAMPLE_SEARCHES,
  LAST_FREE_SEARCH_COPY,
  NO_MATCH_COPY,
  REQUEST_DATASET_URL,
  SEARCH_SENT_COPY,
  SIGNUP_REQUIRED_BODY,
  SIGNUP_REQUIRED_TITLE,
} from './copy';
import { DatasetDetail } from './DatasetDetail';
import { DatasetRow } from './DatasetRow';
import { pendingChartProject } from './pending-chart';
import { FIND_DATA_STATE_KEY, type FindDataRequest } from './request';
import { useCardBuild } from './use-card-build';
import { useDatasetSearch } from './use-dataset-search';
import { useConnectOpenData } from './useConnectOpenData';

/** The client the page uses; it reads the API address once, when the module loads. */
const openData = createOpenDataClient();

/** Props for {@link FindDataScreen}. */
export interface FindDataScreenProps {
  /** The route's search text, already trimmed; absent opens the page with no search. */
  query?: string;
}

/** Searches public data and opens a chart from the selected dataset. */
export function FindDataScreen({ query }: FindDataScreenProps) {
  const { themes } = useThemeStore();
  const { start, pending, failure } = useStartChart();
  const startFromPaste = (pasted: string) =>
    void start(
      async () =>
        isJsonDocument(pasted)
          ? newChartFromText(pasted)
          : newChartFromText(pasted, (await defaultTheme(themes)) ?? undefined),
      { firstSuggestion: !isJsonDocument(pasted) },
    );
  const startForAssistant = (request: FindDataRequest, dataset: DatasetSummary) =>
    start(async () => pendingChartProject(dataset, (await defaultTheme(themes)) ?? undefined), {
      firstSuggestion: false,
      historyState: { [FIND_DATA_STATE_KEY]: request },
      callerShowsFailure: true,
    });
  const pasteOnPage = useEffectEvent((event: globalThis.ClipboardEvent) => {
    if (isTextEntry(event.target)) return;
    const value = event.clipboardData?.getData('text/plain') ?? '';
    if (!value.trim()) return;
    event.preventDefault();
    startFromPaste(value);
  });
  useEffect(() => {
    document.addEventListener('paste', pasteOnPage);
    return () => document.removeEventListener('paste', pasteOnPage);
  }, []);
  const [text, setText] = useState(query ?? '');
  const [selected, setSelected] = useState<string>();
  const { hasKey, status, shown, search, reset, lastQuestion, connected } =
    useDatasetSearch(openData);
  const { building, failure: buildFailure, build, clearFailure } = useCardBuild(startForAssistant);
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
  const runQuery = useEffectEvent((value: string | undefined) => {
    setText(value ?? '');
    clearFailure();
    connect.clearStatus();
    if (value && !connect.finishing) void search(value);
    else if (!value) reset();
  });
  useEffect(() => {
    runQuery(query);
  }, [query]);
  useEffect(() => {
    setSelected(shown.datasets[0]?.ref);
  }, [shown.datasets]);
  const navigate = (value: string) => {
    const next = value.trim();
    if (!next) return;
    const hash = formatAppRoute({ name: 'new', view: 'find', q: next });
    if (location.hash === hash) {
      clearFailure();
      connect.clearStatus();
      void search(next);
    } else location.hash = hash;
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    navigate(text);
  };
  const paste = (event: ClipboardEvent) => {
    const value = event.clipboardData.getData('text/plain');
    if (value.includes('\t') && value.includes('\n')) {
      event.preventDefault();
      startFromPaste(value);
    }
  };
  const current = shown.datasets.find((dataset) => dataset.ref === selected) ?? shown.datasets[0];
  return (
    <>
      <LibraryTopBar>
        <span className="type-body-strong text-ink">Untitled chart</span>
        <nav aria-label="Steps" className="-my-1 flex gap-6 self-stretch sm:mx-auto">
          <a
            href="#/new"
            aria-current="step"
            className="type-body-strong inline-flex min-h-topbar items-center border-b-2 border-accent text-ink no-underline focus-visible:focus-ring"
          >
            {STEP_LABELS.data}
          </a>
          <span className="type-body-strong inline-flex min-h-topbar items-center border-b-2 border-transparent text-muted">
            {STEP_LABELS.visualize}
          </span>
          <span className="type-body-strong inline-flex min-h-topbar items-center border-b-2 border-transparent text-muted">
            {STEP_LABELS.publish}
          </span>
        </nav>
      </LibraryTopBar>
      <main className="mx-auto grid w-full max-w-300 gap-5 px-8 py-8">
        <nav aria-label="Breadcrumb" className="type-caption text-muted">
          <a href="#/new" className="underline">
            New chart
          </a>{' '}
          / Public data
        </nav>
        <h1 className="type-headline text-ink">Public data</h1>
        <form className="flex max-w-180 gap-2" onSubmit={submit} onPaste={paste}>
          <TextField
            label="Search public data"
            placeholder="How has rent changed in each state since 2015?"
            value={text}
            onChange={setText}
            isDisabled={pending}
          />
          <Button type="submit" isDisabled={pending || !text.trim()}>
            Search
          </Button>
        </form>
        {hasKey === false && <p className="type-caption text-muted">{SEARCH_SENT_COPY}</p>}
        <div className="flex flex-wrap gap-2">
          {EXAMPLE_SEARCHES.map((example) => (
            <Button
              key={example}
              variant="ghost"
              isDisabled={pending}
              onPress={() => navigate(example)}
            >
              {example}
            </Button>
          ))}
        </div>
        <output
          aria-live="polite"
          aria-label="Search status"
          aria-busy={status.kind === 'searching'}
          className="grid gap-3"
        >
          {status.kind === 'searching' && <p className="type-body text-muted">Searching</p>}
          {status.kind === 'found' && (
            <>
              <p className="type-caption text-muted">
                {shown.datasets.length} {shown.datasets.length === 1 ? 'dataset' : 'datasets'}{' '}
                found. The bar shows the years each one covers, from 1980 to today.
              </p>
              {status.lastFreeSearch && (
                <p className="type-caption text-muted">{LAST_FREE_SEARCH_COPY}</p>
              )}
            </>
          )}
          {status.kind === 'noMatch' && (
            <div>
              <p>{NO_MATCH_COPY}</p>
              <Button
                variant="text"
                href={REQUEST_DATASET_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                Request this dataset
              </Button>
            </div>
          )}
          {status.kind === 'signupRequired' && (
            <Notice
              title={SIGNUP_REQUIRED_TITLE}
              isLive={false}
              actions={
                <Button isDisabled={connect.finishing} onPress={() => void connect.start()}>
                  Sign up free
                </Button>
              }
            >
              {SIGNUP_REQUIRED_BODY}
            </Notice>
          )}
          {status.kind === 'failed' && <p className="type-body text-ink-2">{status.message}</p>}
          {connect.finishing && <p>Finishing OpenData connection</p>}
          {connect.waiting && (
            <div>
              <p>Waiting for OpenData</p>
              <Button onPress={connect.cancel}>Cancel</Button>
            </div>
          )}
          {connect.blocked && (
            <Button onPress={() => void connect.sameTab()}>Connect in this tab</Button>
          )}
          {connect.notice && <p className="type-body text-muted">{connect.notice}</p>}
          {connect.error && <Notice tone="danger" title={connect.error} isLive={false} />}
        </output>
        {current && (
          <div className="flex border-t border-line-strong">
            <ListBox
              aria-label="Search results"
              selectionMode="single"
              selectionBehavior="replace"
              disallowEmptySelection
              selectedKeys={new Set([current.ref])}
              onSelectionChange={(keys) => {
                if (!pending && keys !== 'all') setSelected(String([...keys][0]));
              }}
              className="w-3/5 outline-none"
            >
              {shown.datasets.map((dataset) => (
                <DatasetRow key={dataset.ref} dataset={dataset} />
              ))}
            </ListBox>
            <div className="w-2/5">
              <DatasetDetail
                dataset={current}
                pending={building === current.ref}
                disabled={pending}
                onUse={() =>
                  void build(
                    { question: shown.question, dataset: current.ref, summary: current },
                    current,
                  )
                }
              />
            </div>
          </div>
        )}
        {(failure || buildFailure) && (
          <Notice tone="danger" title="Could not create the chart">
            {failure || buildFailure}
          </Notice>
        )}
      </main>
    </>
  );
}
