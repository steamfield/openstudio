/** Starts a chart from pasted table or project text, using the author's default theme. */
import { isJsonDocument, newChartFromText } from '@openstudio/core/new-chart';
import { useThemeStore } from '../app/StoreProvider';
import { defaultTheme } from '../themes/theme-library';
import type { useStartChart } from './use-start-chart';

export function useStartFromPaste(start: ReturnType<typeof useStartChart>['start']) {
  const { themes } = useThemeStore();
  return (pasted: string) =>
    void start(
      async () =>
        isJsonDocument(pasted)
          ? newChartFromText(pasted)
          : newChartFromText(pasted, (await defaultTheme(themes)) ?? undefined),
      { firstSuggestion: !isJsonDocument(pasted) },
    );
}
