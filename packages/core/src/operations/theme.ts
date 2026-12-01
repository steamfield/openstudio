/**
 * Operations that tie a chart to a theme: applying a theme, dark mode and output locale.
 * The registry imports this list; add an operation here and nowhere else.
 */

import { matchLocale } from '@opendata-ai/openchart-core';
import { updateSpec } from '../project';
import { withTheme } from '../theme/chart-theme';
import { DARK_MODE_NAMES, DARK_MODES } from '../theme/dark-mode';
import { LOCALE_NAMES } from '../theme/locales';
import { parseTheme, ThemeFormatError } from '../theme/parse';
import type { ThemeInput } from '../theme/types';
import {
  callInput,
  defineOperation,
  readNullable,
  readObject,
  readOneOf,
  readString,
} from './define';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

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
    name: 'theme.setLocale',
    callInput: callInput<{ locale: string | null }>(),
    parse: (input) => readNullable(input, 'locale', readString),
    label: (locale) =>
      locale === null
        ? 'Use the theme’s locale'
        : `Set output locale to ${LOCALE_NAMES[matchLocale(locale) ?? 'en-US']}`,
    run: (project, locale) => {
      if (locale !== null && !locale.trim())
        throw new OperationInputError('“locale” must not be blank. Choose an output locale.');
      const canonical = locale === null ? null : matchLocale(locale);
      if (locale !== null && canonical === null)
        throw new OperationRefusedError(`“${locale}” is not available yet. Choose another locale.`);
      const { locale: _locale, ...spec } = project.spec;
      return updateSpec(project, canonical === null ? spec : { ...spec, locale: canonical });
    },
  }),
  defineOperation({
    name: 'theme.setDarkMode',
    callInput: callInput<{ mode: (typeof DARK_MODES)[number] }>(),
    parse: (input) => readOneOf(input, 'mode', DARK_MODES),
    label: (mode) => `Set dark mode to ${DARK_MODE_NAMES[mode]}`,
    run: (project, mode) => ({ ...project, theme: { ...project.theme, darkMode: mode } }),
  }),
] as const satisfies readonly AnyOperationDef[];
