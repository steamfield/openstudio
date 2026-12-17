/** Starts a chart from pasted table or project text, using the author's default theme. */
import { isJsonDocument, newChartFromText } from '@openstudio/core/new-chart';
import { chartSnapshot } from '@openstudio/core/opendata/chart-result';
import { useThemeStore } from '../app/StoreProvider';
import { useSnapshotReview } from '../shared/SnapshotReview';
import { defaultTheme } from '../themes/theme-library';
import type { useStartChart } from './use-start-chart';

/** Shares the same review dialog between pasted charts and JSON files. */
export function useStartFromPaste(start: ReturnType<typeof useStartChart>['start']) {
  const { themes } = useThemeStore();
  const { review, dialog } = useSnapshotReview();
  function startFromPaste(pasted: string) {
    const json = isJsonDocument(pasted);
    void start(
      async () => {
        if (!json) return newChartFromText(pasted, (await defaultTheme(themes)) ?? undefined);
        const snapshot = chartSnapshot(pasted);
        if (!snapshot) return newChartFromText(pasted);
        return (await review(snapshot)) ? snapshot.project : null;
      },
      { firstSuggestion: !json },
    );
  }
  return { startFromPaste, review, dialog };
}
