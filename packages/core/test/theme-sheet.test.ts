import { validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, test } from 'vitest';
import { themeSheetSpecs } from '../samples/theme-sheet';
import { BUILT_IN_THEMES } from '../src/theme/built-in';

describe('the theme sheet follows the chosen theme', () => {
  test('contains a line, a bar, a map and a table without pinned colors', () => {
    expect(themeSheetSpecs.map((spec) => ('type' in spec ? spec.type : spec.mark))).toEqual([
      'line',
      'bar',
      'map',
      'table',
    ]);
    for (const spec of themeSheetSpecs) {
      expect(spec.theme).toBeUndefined();
      if ('encoding' in spec && spec.encoding.color && 'scale' in spec.encoding.color) {
        expect(spec.encoding.color.scale?.range).toBeUndefined();
        expect(spec.encoding.color.scale?.scheme).toBeUndefined();
      }
    }
  });
  test.each(BUILT_IN_THEMES)('validates all four charts with $name', (theme) => {
    expect(
      themeSheetSpecs.map(
        (spec) => validateSpec({ ...structuredClone(spec), theme: theme.config }).errors,
      ),
    ).toEqual([[], [], [], []]);
  });
});
