import { resolveTheme } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { builtInThemeInput } from './studio-export';
import { builtInThemes } from './studio-themes';

it('offers exactly the editor’s built-in theme inputs and their first six swatches', () => {
  expect(builtInThemes).toEqual(
    [
      'clarity',
      'broadsheet',
      'wire',
      'high-contrast',
      'studio-record',
      'studio-weekly',
      'studio-atlas',
      'studio-ledger',
      'studio-bulletin',
    ].map((id) => {
      const theme = builtInThemeInput(id);
      return { ...theme, swatches: resolveTheme(theme.config).colors.categorical.slice(0, 6) };
    }),
  );
});
