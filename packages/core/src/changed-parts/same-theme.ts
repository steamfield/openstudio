/** Whether two charts follow the same theme and draw the same look from it. */

import type { ThemeConfig } from '@opendata-ai/openchart-core';
import { sameJson } from '../document';
import type { StudioProject } from '../project';
import { chartTheme, themeIsCurrent } from '../theme/chart-theme';
import { darkModeOf } from '../theme/dark-mode';

/** The followed theme's id, the dark mode as read, and any key a newer build added. */
function followed(project: StudioProject): unknown {
  const { ref, darkMode: _darkMode, ...added } = chartTheme(project);
  return { id: ref?.id, darkMode: darkModeOf(project), added };
}

/** A snapshot rebuilt from the same theme can be written differently and still draw the same. */
function drawsAlike(before: StudioProject, config: ThemeConfig | undefined): boolean {
  if (sameJson(before.spec.theme, config)) return true;
  const snapshot = { id: '', name: '', config: config ?? {}, footer: { attribution: true } };
  return themeIsCurrent(before, snapshot);
}

/**
 * True when neither the theme, its dark mode nor the look it gives the chart changed. The theme's
 * name isn't compared: renaming a theme changes no chart.
 */
export function sameTheme(before: StudioProject, after: StudioProject): boolean {
  return sameJson(followed(before), followed(after)) && drawsAlike(before, after.spec.theme);
}
