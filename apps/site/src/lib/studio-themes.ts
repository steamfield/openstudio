/** Browser-safe, mount-free theme data shared with the editor. */
import { resolveTheme } from '@opendata-ai/openchart-core';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';

export { chartTheme } from '@openstudio/core/theme/chart-theme';
export { DARK_MODE_NAMES, DARK_MODES, darkModeOf } from '@openstudio/core/theme/dark-mode';
export { LOCALE_NAMES } from '@openstudio/core/theme/locales';
export type { DarkModeSetting } from '@openstudio/core/theme/types';

/** The same built-in rows and theme inputs as Layout's Theme grid. */
export const builtInThemes = BUILT_IN_THEMES.map(({ id, name, config, footer }) => ({
  id,
  name,
  config,
  footer,
  swatches: resolveTheme(config).colors.categorical.slice(0, 3),
}));
