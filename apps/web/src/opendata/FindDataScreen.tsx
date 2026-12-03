/** The public-data search page at `#/new/find`: results beside the selected dataset's detail. */

import { isJsonDocument, newChartFromText } from '@openstudio/core/new-chart';
import { useThemeStore } from '../app/StoreProvider';
import { LibraryTopBar } from '../library/LibraryTopBar';
import { useStartChart } from '../library/use-start-chart';
import { defaultTheme } from '../themes/theme-library';
import { Notice } from '../ui';
import { createOpenDataClient, type DatasetSummary } from './client';
import { FindDataSection } from './FindDataSection';
import { pendingChartProject } from './pending-chart';
import { FIND_DATA_STATE_KEY, type FindDataRequest } from './request';

/** The client the page uses; it reads the API address once, when the module loads. */
const openData = createOpenDataClient();

/** Props for {@link FindDataScreen}. */
export interface FindDataScreenProps {
  /** The route's search text, already trimmed; absent opens the page with no search. */
  query?: string;
}

/** Scaffold: renders the existing section until the page is built. */
export function FindDataScreen(_props: FindDataScreenProps) {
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
  return (
    <>
      <LibraryTopBar>
        <span className="type-body-strong text-ink">Public data</span>
      </LibraryTopBar>
      <main className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-8 sm:px-6">
        <h1 className="sr-only">Public data</h1>
        <FindDataSection
          client={openData}
          disabled={pending}
          onBuild={startForAssistant}
          onTablePaste={startFromPaste}
        />
        {failure && (
          <Notice tone="danger" title="Could not create the chart">
            {failure}
          </Notice>
        )}
      </main>
    </>
  );
}
