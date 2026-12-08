/** The landing themes island's electricity chart, with real core theme snapshots. */
import { themesChart } from '../../../landing/themes';
import type { StudioProject } from '../../../lib/studio-demo';
import { demoContext, runOperation } from '../../../lib/studio-demo-operations';
import { newProject } from '../../../lib/studio-theme-project';
import { builtInThemes, chartTheme, darkModeOf } from '../../../lib/studio-themes';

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
