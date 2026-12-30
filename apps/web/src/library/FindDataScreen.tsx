/** The public-data search page at `#/new/find`: results beside the selected dataset's detail. */

import { type ClipboardEvent, type FormEvent, useEffect, useEffectEvent, useState } from 'react';
import { ListBox } from 'react-aria-components';
import { FIND_QUERY_LIMIT, formatAppRoute, parseAppRoute } from '../app/routes';
import { useThemeStore } from '../app/StoreProvider';
import { OpenDataKeyForm, OpenDataWait } from '../assistant/keys/OpenDataKeyForm';
import { createOpenDataClient, type DatasetSummary } from '../opendata/client';
import {
  CONNECT_FAILED_BODY,
  CONNECT_FAILED_TITLE,
  EXAMPLE_SEARCHES,
  LAST_FREE_SEARCH_COPY,
  NO_MATCH_COPY,
  OPENDATA_DISCONNECTED_BODY,
  OPENDATA_DISCONNECTED_TITLE,
  REQUEST_DATASET_URL,
  SEARCH_RATE_LIMIT_BODY,
  SEARCH_REFUSED_BODY,
  SEARCH_REFUSED_TITLE,
  SEARCH_SENT_COPY,
  SIGNUP_REQUIRED_BODY,
  SIGNUP_REQUIRED_TITLE,
  UNREACHABLE_BODY,
  UNREACHABLE_TITLE,
} from '../opendata/copy';
import { DatasetDetail } from '../opendata/DatasetDetail';
import { DatasetRow } from '../opendata/DatasetRow';
import { FindDataPlaceholder } from '../opendata/FindDataPlaceholder';
import { MISSING_QUESTION } from '../opendata/PendingRequestNotice';
import { pendingChartProject } from '../opendata/pending-chart';
import type { FindDataRequest } from '../opendata/request';
import { type DatasetSearchCache, useDatasetSearch } from '../opendata/use-dataset-search';
import { useConnectOpenData } from '../opendata/useConnectOpenData';
import { defaultTheme } from '../themes/theme-library';
import { Button, Disclosure, Notice, TextField, Working } from '../ui';
import { LibraryTopBar } from './LibraryTopBar';
import { EditorWidthNote, NewChartTopBar } from './NewChartTopBar';
import { StorageUnavailableNotice } from './StorageUnavailableNotice';
import { usePagePaste } from './use-page-paste';
import { useStartChart, useWaitingDraft } from './use-start-chart';
import { useStartFromPaste } from './use-start-from-paste';

/** The client the page uses; it reads the API address once, when the module loads. */
const openData = createOpenDataClient();

/** Props for {@link FindDataScreen}. */
export interface FindDataScreenProps {
  projectId?: string;
  /** The route's search text, already trimmed; absent opens the page with no search. */
  query?: string;
  cache: DatasetSearchCache;
}

/** Searches public data and opens a chart from the selected dataset. */
export function FindDataScreen(props: FindDataScreenProps) {
  const route = parseAppRoute(location.hash);
  return route.name === 'new' && route.chartId ? (
    <DraftSearch key={route.chartId} id={route.chartId} cache={props.cache} />
  ) : (
    <SearchPage {...props} />
  );
}

function DraftSearch({ id, cache }: { id: string; cache: DatasetSearchCache }) {
  const draft = useWaitingDraft(id);
  if (!draft) return <Working label="Opening chart" />;
  return <SearchPage cache={cache} draft={draft} />;
}

type SearchProps = FindDataScreenProps & { draft?: ReturnType<typeof useWaitingDraft> };

function SearchPage({ projectId, query, cache, draft }: SearchProps) {
  const { themes } = useThemeStore();
  const { start, pending, failure, clearFailure, unavailableReason } = useStartChart(projectId);
  const [chartAction, setChartAction] = useState<
    { kind: 'dataset'; ref: string } | { kind: 'paste' }
  >();
  const { startFromPaste, dialog } = useStartFromPaste((buildProject, options) =>
    start(() => {
      setChartAction({ kind: 'paste' });
      return buildProject();
    }, options),
  );
  const startForAssistant = (request: FindDataRequest) => {
    const dataset = request.summary;
    if (draft) return draft.open(request);
    return start(
      async () => {
        setChartAction({ kind: 'dataset', ref: dataset.ref });
        return pendingChartProject(dataset, (await defaultTheme(themes)) ?? undefined);
      },
      {
        firstSuggestion: false,
        search: request,
      },
    );
  };
  const [text, setText] = useState(
    query ?? draft?.question ?? draft?.title.slice(0, FIND_QUERY_LIMIT) ?? '',
  );
  const [selected, setSelected] = useState<string>();
  const { hasKey, status, shown, search, restore, reset, lastQuestion, connected } =
    useDatasetSearch(openData, cache);
  const connect = useConnectOpenData({
    resume: { surface: 'search', question: lastQuestion.current },
    returnHash: formatAppRoute({
      name: 'new',
      view: 'find',
      q: lastQuestion.current,
      projectId,
      chartId: draft?.id,
    }),
    async onConnected(resume) {
      connected();
      const question = resume?.surface === 'search' ? resume.question : lastQuestion.current;
      if (!question.trim()) return;
      setText(question);
      await search(question);
    },
    onReturn(resume) {
      if (resume.surface !== 'search' || !resume.question.trim()) return;
      lastQuestion.current = resume.question;
      setText(resume.question);
      return resume;
    },
  });
  const runQuery = useEffectEvent((value: string | undefined) => {
    setText(value ?? '');
    clearFailure();
    connect.clearStatus();
    if (connect.finishing) {
      lastQuestion.current = value ?? '';
      return;
    }
    connect.cancel();
    if (value) void restore(value);
    else reset();
  });
  useEffect(() => {
    if (!draft) runQuery(query);
  }, [query, draft]);
  useEffect(() => {
    setSelected(shown.datasets[0]?.ref);
  }, [shown.datasets]);
  const navigate = (value: string) => {
    const next = value.trim();
    if (!next) return;
    clearFailure();
    connect.cancel();
    connect.clearStatus();
    void search(next);
    if (draft) {
      setText(next);
      return;
    }
    const hash = formatAppRoute({ name: 'new', view: 'find', q: next, projectId });
    if (location.hash !== hash) location.hash = hash;
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    navigate(text);
  };
  const pasteTable = (value: string) => {
    if (draft) draft.open({ paste: value });
    else startFromPaste(value);
  };
  const paste = (event: ClipboardEvent) => {
    const value = event.clipboardData.getData('text/plain');
    if (value.includes('\t') && value.includes('\n')) {
      event.preventDefault();
      pasteTable(value);
    }
  };
  usePagePaste((value) => {
    if (value.includes('\t') && value.includes('\n')) pasteTable(value);
    else setText(value.slice(0, FIND_QUERY_LIMIT));
  });
  const back = draft?.back ?? formatAppRoute({ name: 'new', projectId });
  const current = shown.datasets.find((dataset) => dataset.ref === selected) ?? shown.datasets[0];
  const detailFailure =
    status.kind !== 'searching' &&
    current &&
    chartAction?.kind === 'dataset' &&
    chartAction.ref === current.ref
      ? failure
      : '';
  return (
    <div className="flex min-h-full flex-col lg:h-full">
      {draft ? (
        <LibraryTopBar>
          <span className="type-body-strong truncate text-ink">{draft.title}</span>
          <Button href={back}>Back to chart</Button>
        </LibraryTopBar>
      ) : (
        <NewChartTopBar projectId={projectId} />
      )}
      <main className="mx-auto flex min-h-0 min-w-0 w-full max-w-300 flex-1 flex-col gap-5 px-4 py-8 sm:px-8">
        {draft ? (
          !draft.question &&
          !lastQuestion.current && <p className="type-body text-ink-2">{MISSING_QUESTION}</p>
        ) : (
          <nav aria-label="Breadcrumb" className="type-caption text-muted">
            <a href={back} className="underline">
              New chart
            </a>{' '}
            / Public data
          </nav>
        )}
        <h1 className="type-headline text-ink">Public data</h1>
        <EditorWidthNote />
        {unavailableReason && <StorageUnavailableNotice reason={unavailableReason} />}
        <FindDataSearchForm
          text={text}
          setText={setText}
          pending={pending}
          hasKey={hasKey}
          submit={submit}
          paste={paste}
          navigate={navigate}
        />
        <FindDataStatus
          status={status}
          shown={shown}
          connect={connect}
          searchAgain={() => navigate(lastQuestion.current)}
          ownData={back}
        />
        {failure && !detailFailure && (
          <section aria-label="Chart creation failure">
            <Notice tone="danger" title="Could not create the chart">
              {failure}
            </Notice>
          </section>
        )}
        {status.kind === 'searching' && <FindDataPlaceholder />}
        {status.kind !== 'searching' && (
          <FindDataResults
            hasKey={hasKey}
            existingDraft={!!draft}
            current={current}
            datasets={shown.datasets}
            pending={pending}
            failure={detailFailure}
            setSelected={setSelected}
            onUse={(dataset) =>
              void startForAssistant({
                question: shown.question,
                dataset: dataset.ref,
                summary: dataset,
              })
            }
          />
        )}
      </main>
      {dialog}
    </div>
  );
}

function FindDataSearchForm({
  text,
  setText,
  pending,
  hasKey,
  submit,
  paste,
  navigate,
}: {
  text: string;
  setText(text: string): void;
  pending: boolean;
  hasKey: boolean | undefined;
  submit(event: FormEvent): void;
  paste(event: ClipboardEvent): void;
  navigate(text: string): void;
}) {
  return (
    <>
      <form className="flex max-w-180 gap-2" onSubmit={submit} onPaste={paste}>
        <TextField
          label="Search public data"
          maxLength={FIND_QUERY_LIMIT}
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
    </>
  );
}

function FindDataStatus({
  status,
  shown,
  connect,
  searchAgain,
  ownData,
}: {
  status: ReturnType<typeof useDatasetSearch>['status'];
  shown: ReturnType<typeof useDatasetSearch>['shown'];
  connect: ReturnType<typeof useConnectOpenData>;
  searchAgain(): void;
  /** Where Use your own data returns, keeping the draft or destination project. */
  ownData: string;
}) {
  const [pasting, setPasting] = useState(false);
  const canConnect = status.kind === 'signupRequired' || status.kind === 'disconnected';
  const denied = connect.notice && !connect.line;
  return (
    <output
      aria-live={
        // Connect progress and denied consent still use this live region.
        connect.waiting || connect.finishing || connect.notice
          ? 'polite'
          : status.kind === 'disconnected' ||
              status.kind === 'unreachable' ||
              status.kind === 'refused' ||
              connect.error
            ? 'off'
            : 'polite'
      }
      aria-label="Search status"
      className="grid gap-3"
    >
      {status.kind === 'searching' && <Working label="Searching public data" live={false} />}
      {status.kind === 'found' && (
        <>
          <p className="type-caption text-muted">
            {shown.datasets.length} {shown.datasets.length === 1 ? 'dataset' : 'datasets'} found.
            The bar shows the years each one covers, from 1980 to today.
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
      {status.kind === 'signupRequired' && !connect.waiting && (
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
      {status.kind === 'disconnected' && !connect.waiting && (
        <Notice
          tone="warning"
          title={OPENDATA_DISCONNECTED_TITLE}
          actions={
            <Button isDisabled={connect.finishing} onPress={() => void connect.start()}>
              Reconnect OpenData
            </Button>
          }
        >
          {OPENDATA_DISCONNECTED_BODY}
        </Notice>
      )}
      {(status.kind === 'unreachable' || status.kind === 'refused') && (
        <Notice
          tone={status.kind === 'unreachable' ? 'danger' : 'warning'}
          title={status.kind === 'unreachable' ? UNREACHABLE_TITLE : SEARCH_REFUSED_TITLE}
          actions={
            <>
              <Button onPress={searchAgain}>Search again</Button>
              <Button href={ownData}>Use your own data</Button>
            </>
          }
        >
          {status.kind === 'unreachable' ? (
            UNREACHABLE_BODY
          ) : (
            <>
              <p>{status.rateLimited ? SEARCH_RATE_LIMIT_BODY : SEARCH_REFUSED_BODY}</p>
              <Disclosure label="Details">{status.detail}</Disclosure>
            </>
          )}
        </Notice>
      )}
      {connect.finishing && <p>Finishing OpenData connection</p>}
      {connect.waiting ? (
        <OpenDataWait connect={connect} onPaste={() => setPasting(true)} />
      ) : (
        !connect.finishing &&
        (connect.blocked ||
          connect.error ||
          denied ||
          canConnect ||
          (pasting && status.kind === 'idle')) && (
          <Disclosure
            label="Paste a key instead"
            isExpanded={pasting}
            onExpandedChange={setPasting}
          >
            <OpenDataKeyForm connect={connect} />
          </Disclosure>
        )
      )}
      {denied && !canConnect && <Button onPress={() => void connect.start()}>Connect again</Button>}
      {connect.blocked && (
        <Button onPress={() => void connect.sameTab()}>Connect in this tab</Button>
      )}
      {connect.notice && <p className="type-body text-muted">{connect.notice}</p>}
      {connect.error && (
        <Notice
          tone="danger"
          title={CONNECT_FAILED_TITLE}
          actions={
            <Button isDisabled={connect.finishing} onPress={() => void connect.start()}>
              Connect again
            </Button>
          }
        >
          <p>{connect.blocked ? 'Allow popups, or connect in this tab.' : CONNECT_FAILED_BODY}</p>
          <Disclosure label="Details">{connect.error}</Disclosure>
        </Notice>
      )}
    </output>
  );
}

function FindDataResults({
  hasKey,
  existingDraft,
  current,
  datasets,
  pending,
  failure,
  setSelected,
  onUse,
}: {
  hasKey: boolean | undefined;
  existingDraft: boolean;
  current: DatasetSummary | undefined;
  datasets: DatasetSummary[];
  pending: boolean;
  failure: string;
  setSelected(ref: string): void;
  onUse(dataset: DatasetSummary): void;
}) {
  return (
    <>
      {current && (
        <div className="flex min-h-80 flex-1 flex-col border-t border-line-strong max-lg:divide-y max-lg:divide-line-strong lg:flex-row">
          <ListBox
            aria-label="Search results"
            selectionMode="single"
            selectionBehavior="replace"
            disallowEmptySelection
            selectedKeys={new Set([current.ref])}
            onSelectionChange={(keys) => {
              if (!pending && keys !== 'all') setSelected(String([...keys][0]));
            }}
            className="min-h-0 overflow-y-auto max-lg:max-h-80 lg:w-3/5 outline-none focus-visible:focus-ring-inset"
          >
            {datasets.map((dataset) => (
              <DatasetRow key={dataset.ref} dataset={dataset} />
            ))}
          </ListBox>
          <DatasetDetail
            hasKey={hasKey}
            existingDraft={existingDraft}
            dataset={current}
            pending={pending}
            failure={failure}
            disabled={pending}
            onUse={() => onUse(current)}
          />
        </div>
      )}
    </>
  );
}
