/** Reads a chart's dark mode setting and maps it for outputs that cannot follow a reader's device. */

import type { StudioProject } from '../project';
import type { DarkModeSetting } from './types';

/** Supported modes in the order shown to authors. */
export const DARK_MODES = ['off', 'force', 'auto'] as const satisfies readonly DarkModeSetting[];

/** Visible names shared by the Layout control and operation labels. */
export const DARK_MODE_NAMES: Record<DarkModeSetting, string> = {
  off: 'Light',
  force: 'Dark',
  auto: 'Reader’s device',
};

/** The chart's dark mode: `project.theme.darkMode` when it is a known setting, else 'off'. */
export function darkModeOf(project: StudioProject): DarkModeSetting {
  const value = project.theme?.darkMode;
  return DARK_MODES.find((setting) => setting === value) ?? 'off';
}

/** Dark mode for an image export, which has no reader device to follow, so 'auto' renders light. */
export function exportDarkMode(mode: DarkModeSetting): 'off' | 'force' {
  return mode === 'force' ? 'force' : 'off';
}
