import type { CommandDeps } from '../editor/commands/commands';
import { createMemoryThemeStore } from '../store/open-theme-store';

/** Supplies a real chart-scoped export session to command tests that do not mount the editor. */
export function commandDeps(
  deps: Omit<CommandDeps, 'chartExports' | 'chart'> & {
    chart?: Omit<NonNullable<CommandDeps['chart']>, 'themes'> &
      Partial<Pick<NonNullable<CommandDeps['chart']>, 'themes'>>;
  },
): CommandDeps {
  return {
    ...deps,
    chart: deps.chart
      ? { ...deps.chart, themes: deps.chart.themes ?? createMemoryThemeStore() }
      : undefined,
    chartExports: { urls: new Set(), signal: new AbortController().signal },
  };
}
