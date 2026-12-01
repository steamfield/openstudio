/**
 * Operations that tie a chart to a theme: applying a theme and setting dark mode.
 * The registry imports this list; add an operation here and nowhere else.
 */

import { withTheme } from '../theme/chart-theme';
import { parseTheme, ThemeFormatError } from '../theme/parse';
import type { ThemeInput } from '../theme/types';
import { callInput, defineOperation, readObject, readOneOf } from './define';
import { type AnyOperationDef, OperationInputError } from './types';

const DARK_MODES = ['off', 'force', 'auto'] as const;

const DARK_MODE_NAMES: Record<(typeof DARK_MODES)[number], string> = {
  off: 'Light',
  force: 'Dark',
  auto: 'Reader’s device',
};

/** Every operation in this area, in the order the registry lists them. */
export const themeOperations = [
  defineOperation({
    name: 'theme.apply',
    callInput: callInput<{ theme: ThemeInput }>(),
    parse: (input): ThemeInput => {
      const theme = readObject(input, 'theme');
      try {
        return parseTheme({ ...theme, format: 'openstudio-theme', version: 1, fonts: [] });
      } catch (cause) {
        if (cause instanceof ThemeFormatError)
          throw new OperationInputError(cause.message, { cause });
        throw cause;
      }
    },
    label: (theme) => `Apply theme “${theme.name}”`,
    run: withTheme,
  }),
  defineOperation({
    name: 'theme.setDarkMode',
    callInput: callInput<{ mode: (typeof DARK_MODES)[number] }>(),
    parse: (input) => readOneOf(input, 'mode', DARK_MODES),
    label: (mode) => `Set dark mode to ${DARK_MODE_NAMES[mode]}`,
    run: (project, mode) => ({ ...project, theme: { ...project.theme, darkMode: mode } }),
  }),
] as const satisfies readonly AnyOperationDef[];
