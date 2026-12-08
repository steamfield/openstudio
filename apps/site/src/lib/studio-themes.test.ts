import { resolveTheme } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { builtInThemeInput } from './studio-export';
import { builtInThemes } from './studio-themes';

it('offers exactly the editor’s built-in theme inputs and their first three swatches', () => {
  expect(builtInThemes).toEqual(
    ['clarity', 'broadsheet', 'wire', 'high-contrast'].map((id) => {
      const theme = builtInThemeInput(id);
      return { ...theme, swatches: resolveTheme(theme.config).colors.categorical.slice(0, 3) };
    }),
  );
});
