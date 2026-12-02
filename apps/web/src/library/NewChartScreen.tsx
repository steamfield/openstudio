/**
 * Intake for a new chart from pasted data, a file or a sample. A paste anywhere on the page
 * outside a text field creates the chart from the pasted text.
 */

import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { isJsonDocument, newChartFromText } from '@openstudio/core/new-chart';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { chartHash, STEP_LABELS } from '../app/routes';
import { useChartStore, useThemeStore } from '../app/StoreProvider';
import { createChart } from '../charts/library-actions';
import { libraryFailureDetail } from '../charts/library-failure';
import { createOpenDataClient, type DatasetSummary } from '../opendata/client';
import { FindDataSection } from '../opendata/FindDataSection';
import { pendingChartProject } from '../opendata/pending-chart';
import { FIND_DATA_STATE_KEY, type FindDataRequest } from '../opendata/request';
import { type SheetChoice, useSheetChoice } from '../shared/SheetPicker';
import { isTextEntry } from '../shared/text-entry';
import type { ThemeStore } from '../store/theme-types';
import { defaultTheme } from '../themes/theme-library';
import { Button, Dropzone, Field, Notice, TextArea } from '../ui';
import { LibraryTopBar } from './LibraryTopBar';
import {
  CHART_IMPORT_TYPES,
  importFormat,
  readChartImportFile,
  sheetProject,
} from './new-chart-import';
import { StorageUnavailableNotice } from './StorageUnavailableNotice';

const INTAKE_TITLE = 'Paste a table or drop a file';

/** The client the search section uses; it reads the API address once, when the screen loads. */
const openData = createOpenDataClient();

function NewChartTopBar() {
  const step = 'type-body-strong inline-flex min-h-topbar items-center border-b-2';
  return (
    <LibraryTopBar>
      <span className="type-body-strong text-ink">Untitled chart</span>
      <nav aria-label="Steps" className="-my-1 flex gap-6 self-stretch sm:mx-auto">
        <a
          href="#/new"
          aria-current="step"
          className={`${step} border-accent text-ink no-underline focus-visible:focus-ring`}
        >
          {STEP_LABELS.data}
        </a>
        <span className={`${step} border-transparent text-muted`}>{STEP_LABELS.visualize}</span>
        <span className={`${step} border-transparent text-muted`}>{STEP_LABELS.publish}</span>
      </nav>
    </LibraryTopBar>
  );
}

function SampleChoices({
  pending,
  onChoose,
}: {
  pending: boolean;
  onChoose(project: () => StudioProject): void;
}) {
  return (
    <section aria-labelledby="new-chart-samples">
      <h2 id="new-chart-samples" className="type-body-strong border-b border-line-strong pb-2">
        Try a sample
      </h2>
      <ul>
        {referencePatterns.map(({ id, title, description, spec }) => (
          <li
            key={id}
            className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 border-b border-line py-1"
          >
            <Button
              variant="ghost"
              isDisabled={pending}
              onPress={() => onChoose(() => newProject(spec))}
            >
              {title}
            </Button>
            <span className="type-caption text-muted">{description}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Whether `cause` is a refusal of the author's file or text, with a message written to be shown. */
function isRefusal(cause: unknown): cause is Error {
  return (
    cause instanceof ProjectFormatError ||
    cause instanceof ImportRefusedError ||
    cause instanceof SyntaxError
  );
}

function useStartChart() {
  const { store, unavailableReason, location: storeLocation } = useChartStore();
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
   * Resolves with the failure sentence when the chart couldn't be created, else undefined; with
   * `callerShowsFailure` the page's own notice stays empty so the caller can show it instead.
   */
  async function start(
    buildProject: () => StudioProject | Promise<StudioProject | null>,
    options: {
      firstSuggestion: boolean;
      historyState?: Record<string, unknown>;
      callerShowsFailure?: boolean;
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
      if (isCurrent() && !options.callerShowsFailure) setFailure(message);
      return message;
    } finally {
      saving.current = false;
      if (isCurrent()) setPending(false);
    }
  }

  return { unavailableReason, start, pending, failure };
}

/**
 * The project a dropped or chosen file opens. A workbook with several sheets asks which one
 * first, and resolves with null when the author dismisses the question.
 * @throws Whatever reading the file or building the project throws.
 */
async function fileProject(
  file: File,
  chooseSheet: SheetChoice['chooseSheet'],
  themes: ThemeStore,
): Promise<StudioProject | null> {
  const opened = await readChartImportFile(file, themes);
  if (opened.kind === 'project') return opened.project;
  const sheet = await chooseSheet(opened.sheets);
  return sheet && sheetProject(sheet, themes);
}

/**
 * Calls `onText` with the plain text of a paste anywhere on the page, while mounted. A paste into
 * a text field, such as "Or paste data" or the search field, is left to the browser.
 */
function usePagePaste(onText: (text: string) => void) {
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (isTextEntry(event.target)) return;
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!text.trim()) return;
    event.preventDefault();
    onText(text);
  });
  useEffect(() => {
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
}

/** Starts a new chart from the library and opens it on Data after it is saved. */
export function NewChartScreen() {
  const [text, setText] = useState('');
  const { themes } = useThemeStore();
  const fromText = async (pasted: string) =>
    isJsonDocument(pasted)
      ? newChartFromText(pasted)
      : newChartFromText(pasted, (await defaultTheme(themes)) ?? undefined);
  const { unavailableReason, start, pending, failure } = useStartChart();
  const { chooseSheet, sheetPicker } = useSheetChoice();
  const startFromPaste = (pasted: string) =>
    void start(() => fromText(pasted), { firstSuggestion: !isJsonDocument(pasted) });
  usePagePaste(startFromPaste);
  const startForAssistant = (request: FindDataRequest, dataset: DatasetSummary) =>
    start(async () => pendingChartProject(dataset, (await defaultTheme(themes)) ?? undefined), {
      firstSuggestion: false,
      historyState: { [FIND_DATA_STATE_KEY]: request },
      callerShowsFailure: true,
    });
  return (
    <>
      <NewChartTopBar />
      <main className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-8 sm:px-6">
        <h1 className="sr-only">New chart</h1>
        {unavailableReason && <StorageUnavailableNotice reason={unavailableReason} />}
        <FindDataSection
          client={openData}
          disabled={pending}
          onBuild={startForAssistant}
          onTablePaste={startFromPaste}
        />
        <h2 className="sr-only">{INTAKE_TITLE}</h2>
        <fieldset disabled={pending} aria-busy={pending}>
          <Dropzone
            title={INTAKE_TITLE}
            accept={CHART_IMPORT_TYPES}
            onFile={(file) =>
              void start(() => fileProject(file, chooseSheet, themes), {
                get firstSuggestion() {
                  return importFormat(file) !== 'json';
                },
              })
            }
          >
            <p className="type-caption text-muted">
              Copy cells from a spreadsheet and paste them anywhere on this page.
            </p>
            <p className="type-caption text-muted">
              CSV, TSV, XLSX or JSON data, up to 5 MB and 20,000 rows.
            </p>
          </Dropzone>
        </fieldset>
        <div className="grid justify-items-start gap-3">
          <div className="w-full">
            <Field label="Or paste data" layout="stack">
              <TextArea
                label="Or paste data"
                rows={6}
                isMono
                value={text}
                onChange={setText}
                isDisabled={pending}
              />
            </Field>
          </div>
          <Button
            variant="primary"
            isDisabled={pending || !text.trim()}
            onPress={() =>
              void start(() => fromText(text), { firstSuggestion: !isJsonDocument(text) })
            }
          >
            {pending ? 'Creating chart' : 'Create chart'}
          </Button>
        </div>
        {failure && (
          <Notice tone="danger" title="Could not create the chart">
            {failure}
          </Notice>
        )}
        <SampleChoices
          pending={pending}
          onChoose={(buildProject) =>
            void start(
              async () => {
                const theme = await defaultTheme(themes);
                const project = buildProject();
                return theme ? withTheme(project, theme) : project;
              },
              { firstSuggestion: false },
            )
          }
        />
      </main>
      {sheetPicker}
    </>
  );
}
