/**
 * Intake for a new chart from pasted data, a file or a sample. A paste anywhere on the page
 * outside a text field creates the chart from the pasted text.
 */

import { isJsonDocument, newChartFromText } from '@openstudio/core/new-chart';
import type { StudioProject } from '@openstudio/core/project';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { useEffect, useEffectEvent } from 'react';
import { STEP_LABELS } from '../app/routes';
import { useThemeStore } from '../app/StoreProvider';
import { type SheetChoice, useSheetChoice } from '../shared/SheetPicker';
import { isTextEntry } from '../shared/text-entry';
import type { ThemeStore } from '../store/theme-types';
import { defaultTheme } from '../themes/theme-library';
import { Notice } from '../ui';
import { ImportBox } from './ImportBox';
import { LibraryTopBar } from './LibraryTopBar';
import { importFormat, readChartImportFile, sheetProject } from './new-chart-import';
import { PublicDataCard } from './PublicDataCard';
import { SampleTiles } from './SampleTiles';
import { StorageUnavailableNotice } from './StorageUnavailableNotice';
import { useStartChart } from './use-start-chart';

/** The document title and the three authoring steps above intake. */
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
 * a text field, such as "Your data" or the search field, is left to the browser.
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
  return (
    <>
      <NewChartTopBar />
      <main className="mx-auto grid w-full max-w-276 gap-8 px-8 py-10">
        <header className="grid gap-1">
          <h1 className="type-headline text-ink">New chart</h1>
          <p className="type-body-large text-ink-2">
            Bring a table, search public data, or open a sample.
          </p>
        </header>
        {unavailableReason && <StorageUnavailableNotice reason={unavailableReason} />}
        <div className="flex items-start gap-8">
          <ImportBox
            pending={pending}
            onText={startFromPaste}
            onFile={(file) =>
              void start(() => fileProject(file, chooseSheet, themes), {
                get firstSuggestion() {
                  return importFormat(file) !== 'json';
                },
              })
            }
          />
          <PublicDataCard disabled={pending} />
        </div>
        {failure && (
          <Notice tone="danger" title="Could not create the chart">
            {failure}
          </Notice>
        )}
        <SampleTiles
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
