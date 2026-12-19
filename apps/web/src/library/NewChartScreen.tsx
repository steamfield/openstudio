/**
 * Intake for a new chart from pasted data, a file or a sample. A paste anywhere on the page
 * outside a text field creates the chart from the pasted text.
 */

import type { StudioProject } from '@openstudio/core/project';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { useState } from 'react';
import { useThemeStore } from '../app/StoreProvider';
import { type SheetChoice, useSheetChoice } from '../shared/SheetPicker';
import { defaultTheme } from '../themes/theme-library';
import { Notice } from '../ui';
import { ImportBox } from './ImportBox';
import { EditorWidthNote, NewChartTopBar } from './NewChartTopBar';
import { importFormat, readChartImportFile, sheetProject } from './new-chart-import';
import { PublicDataCard } from './PublicDataCard';
import { SampleTiles } from './SampleTiles';
import { StorageUnavailableNotice } from './StorageUnavailableNotice';
import { usePagePaste } from './use-page-paste';
import { useStartChart } from './use-start-chart';
import { useStartFromPaste } from './use-start-from-paste';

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

/** Starts a new chart from the library and opens it on Data after it is saved. */
export function NewChartScreen({
  projectId,
  first = false,
}: {
  projectId?: string;
  first?: boolean;
} = {}) {
  const Wrapper = first ? 'section' : 'main';
  const [text, setText] = useState('');
  const hasDraft = Boolean(text.trim());
  const { themes } = useThemeStore();
  const { unavailableReason, start, pending, failure } = useStartChart(projectId);
  const { chooseSheet, sheetPicker } = useSheetChoice();
  const { startFromPaste, review, dialog } = useStartFromPaste(start);
  usePagePaste(startFromPaste);
  return (
    <>
      {!first && <NewChartTopBar />}
      <Wrapper className="mx-auto grid w-full min-w-0 max-w-276 gap-8 px-4 py-10 sm:px-8">
        <header className="grid gap-1">
          <h1 className="type-headline text-ink">
            {first ? 'Make your first chart' : 'New chart'}
          </h1>
          <p className="type-body-large text-ink-2">
            {hasDraft
              ? 'Create a chart to see suggestions based on your columns.'
              : 'Bring a table, search public data, or open a sample.'}
          </p>
        </header>
        <EditorWidthNote />
        {unavailableReason && <StorageUnavailableNotice reason={unavailableReason} />}
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
          <ImportBox
            text={text}
            onChange={setText}
            pending={pending}
            onText={startFromPaste}
            onFile={(file) =>
              void start(() => fileProject(file, chooseSheet, themes, review), {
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
        {!hasDraft && (
          <SampleTiles
            pending={pending}
            onChoose={(buildProject) =>
              void start(
                async () => {
                  const theme = await defaultTheme(themes);
                  const project = buildProject();
                  return theme ? withTheme(project, theme) : project;
                },
                { firstSuggestion: false, example: true },
              )
            }
          />
        )}
      </Wrapper>
      {sheetPicker}
      {dialog}
    </>
  );
}
