/** Reads a chart's dark mode setting and maps it for outputs that cannot follow a reader's device. */

import type { StudioProject } from '../project';
import type { DarkModeSetting } from './types';

const SETTINGS: readonly DarkModeSetting[] = ['off', 'force', 'auto'];

/** The chart's dark mode: `project.theme.darkMode` when it is a known setting, else 'off'. */
export function darkModeOf(project: StudioProject): DarkModeSetting {
  const value = project.theme?.darkMode;
  return SETTINGS.find((setting) => setting === value) ?? 'off';
}

/** Dark mode for an image export, which has no reader device to follow, so 'auto' renders light. */
export function exportDarkMode(mode: DarkModeSetting): 'off' | 'force' {
  return mode === 'force' ? 'force' : 'off';
}
