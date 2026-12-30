/**
 * The ways into a new chart, shared by the `#/new` screen and the empty library: paste or drop a
 * table, search public data, or open an example. A paste anywhere on the page outside a text field
 * or dialog creates the chart from the pasted text.
 */

import { tableFromCells } from '@openstudio/core/import/table';
import { tableProject } from '@openstudio/core/new-chart';
import type { StudioProject } from '@openstudio/core/project';
import { startedInTheme } from '@openstudio/core/theme/chart-theme';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { useEffect, useState } from 'react';
import { useChartStore, useThemeStore } from '../app/StoreProvider';
import { type SheetChoice, useSheetChoice } from '../shared/SheetPicker';
import { defaultTheme } from '../themes/theme-library';
import { Button, Notice } from '../ui';
import { ImportBox } from './ImportBox';
import { EditorWidthNote } from './NewChartTopBar';
import { importFormat, readChartImportFile, sheetProject } from './new-chart-import';
import { PublicDataCard } from './PublicDataCard';
import { SampleTiles } from './SampleTiles';
import { SavedWhere } from './SavedWhere';
import { StorageUnavailableNotice } from './StorageUnavailableNotice';
import { usePagePaste } from './use-page-paste';
import { useStartChart } from './use-start-chart';
import { useStartFromPaste } from './use-start-from-paste';

/** The examples the empty library offers, as drawn on the FirstRun board. */
const FIRST_RUN_EXAMPLES = ['line', 'ranking', 'map', 'table'];

/**
 * The project a dropped or chosen file opens. A workbook with several sheets asks which one
 * first, and resolves with null when the author dismisses the question.
 * @throws Whatever reading the file or building the project throws.
 */
async function fileProject(
  file: File,
  chooseSheet: SheetChoice['chooseSheet'],
  themes: ThemeStore,
  review: ReturnType<typeof useStartFromPaste>['review'],
): Promise<StudioProject | null> {
  const opened = await readChartImportFile(file, themes);
  if (opened.kind === 'snapshot')
    return (await review(opened.snapshot)) ? opened.snapshot.project : null;
  if (opened.kind === 'project') return opened.project;
  const sheet = await chooseSheet(opened.sheets);
  return sheet && sheetProject(sheet, themes);
}

/** The name of the project new charts go in, once the store has listed it. */
function useProjectName(projectId?: string): string | undefined {
  const { store } = useChartStore();
  const [name, setName] = useState<string>();
  useEffect(() => {
    setName(undefined);
    if (!projectId) return;
    let current = true;
    store.projects.list().then(
      (projects) => {
        if (current) setName(projects.find(({ id }) => id === projectId)?.name);
      },
      // A list that fails leaves the name out; creating the chart reports the store's problem.
      (cause: unknown) => console.warn('Could not read the destination project.', cause),
    );
    return () => {
      current = false;
    };
  }, [store, projectId]);
  return name;
}

/** Props for {@link ChartIntake}. */
export interface ChartIntakeProps {
  /** The project new charts, examples included, are filed in. */
  projectId?: string;
  /** Draws the empty library's compact first-run surface in place of the `#/new` screen. */
  first?: boolean;
}

/** Starts a new chart and opens it on Data after it is saved. */
export function ChartIntake({ projectId, first = false }: ChartIntakeProps) {
  const [text, setText] = useState('');
  const hasDraft = Boolean(text.trim());
  const { themes } = useThemeStore();
  const projectName = useProjectName(projectId);
  const { unavailableReason, start, pending, failure, headings, clearFailure } =
    useStartChart(projectId);
  const { chooseSheet, sheetPicker } = useSheetChoice();
  const { startFromPaste, review, dialog } = useStartFromPaste(start);
  usePagePaste(startFromPaste);
  return (
    <>
      <header className="grid gap-1">
        <h1 className="type-headline text-ink">{first ? 'Make your first chart' : 'New chart'}</h1>
        <p className="type-body-large text-ink-2">
          {hasDraft
            ? 'Create a chart to see suggestions based on your columns.'
            : first
              ? 'Start from your own table, search public data, or open an example to see how one is put together.'
              : 'Bring a table, search public data, or open a sample.'}
        </p>
        {projectName && <p className="type-body text-muted">New charts go in {projectName}.</p>}
      </header>
      {!first && <EditorWidthNote />}
      {!first && unavailableReason && <StorageUnavailableNotice reason={unavailableReason} />}
      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        <ImportBox
          text={text}
          onChange={(value) => {
            setText(value);
            if (headings) clearFailure();
          }}
          pending={pending}
          rows={first ? 7 : 12}
          onText={startFromPaste}
          onFile={(file) =>
            void start(() => fileProject(file, chooseSheet, themes, review), {
              get firstSuggestion() {
                return importFormat(file) !== 'json';
              },
            })
          }
        />
        <PublicDataCard disabled={pending} projectId={projectId} compact={first} />
      </div>
      {failure && (
        <Notice
          tone="danger"
          title="Could not create the chart"
          actions={
            headings && (
              <Button
                isDisabled={pending}
                onPress={() =>
                  void start(
                    async () =>
                      tableProject(
                        tableFromCells(headings.numbered),
                        (await defaultTheme(themes)) ?? undefined,
                      ),
                    { firstSuggestion: true },
                  )
                }
              >
                Use numbered headings
              </Button>
            )
          }
        >
          {failure}
        </Notice>
      )}
      {!hasDraft && (
        <SampleTiles
          pending={pending}
          heading={first ? 'Examples' : 'Try a sample'}
          caption={
            first
              ? 'Each opens as a finished chart under Examples, apart from your own charts.'
              : undefined
          }
          only={first ? FIRST_RUN_EXAMPLES : undefined}
          onChoose={(buildProject) =>
            void start(
              async () => {
                const theme = await defaultTheme(themes);
                const project = buildProject();
                return theme ? startedInTheme(project, theme) : project;
              },
              { firstSuggestion: false, example: true },
            )
          }
        />
      )}
      {first && <SavedWhere />}
      {sheetPicker}
      {dialog}
    </>
  );
}
