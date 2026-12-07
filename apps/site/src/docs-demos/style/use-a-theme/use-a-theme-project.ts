/** The landing themes island's electricity chart, with real core theme snapshots. */
import { themesChart } from '../../../landing/themes';
import type { StudioProject } from '../../../lib/studio-demo';
import { demoContext, runOperation } from '../../../lib/studio-demo-operations';
import { newProject } from '../../../lib/studio-theme-project';
import {
  builtInThemes,
  chartTheme,
  DARK_MODE_NAMES,
  darkModeOf,
  LOCALE_NAMES,
} from '../../../lib/studio-themes';

export function start(): StudioProject {
  // Keep the landing's data and layout, with a decimal place to make locale changes visible.
  const spec = structuredClone(themesChart);
  spec.labels = { ...(typeof spec.labels === 'object' ? spec.labels : {}), format: '.1f' };
  if (spec.encoding.x && 'field' in spec.encoding.x) spec.encoding.x.format = '.1f';
  const result = runOperation(
    newProject(spec),
    {
      name: 'theme.apply',
      input: { theme: builtInThemes[0] },
    },
    demoContext('theme-start', () => 1000),
  );
  if (!result.ok) throw new Error(`W12 sample refused: ${result.message}`);
  return result.project;
}
export function themeState(project: StudioProject) {
  return {
    theme: chartTheme(project).ref?.id ?? null,
    mode: darkModeOf(project),
    locale: project.spec.locale ?? 'theme-default',
  };
}
export function stillAlt(project: StudioProject): string {
  const state = themeState(project);
  const name = builtInThemes.find(({ id }) => id === state.theme)?.name ?? 'Custom';
  const locale =
    state.locale === 'theme-default'
      ? 'Theme default (English (United States))'
      : LOCALE_NAMES[state.locale as keyof typeof LOCALE_NAMES];
  return `Electricity by source, ${name}, ${DARK_MODE_NAMES[state.mode]}, ${locale}`;
}
