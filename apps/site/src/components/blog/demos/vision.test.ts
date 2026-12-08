import { adaptTheme, resolveTheme, simulateColorBlindness } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { sampleProject, specFor } from '../../../lib/studio-demo';
import { columnSpec } from '../../../test/blog-figure-specs';
import { simulatedSpec, VISION_OPTIONS } from './vision';

const spec = specFor(sampleProject(columnSpec));
const light = resolveTheme(spec.theme);
const dark = adaptTheme(light);

/** The palette a spec carries, as light and dark pairs. */
function palettes(drawn: typeof spec) {
  const colors = drawn.theme?.colors;
  if (!colors || Array.isArray(colors)) throw new Error('The spec has no color object.');
  return { stroke: colors.categorical, fill: colors.categoricalFill };
}

it('leaves the chart as authored for Typical', () => {
  expect(simulatedSpec(spec, null)).toBe(spec);
});

it('replaces both palettes with the simulation of the light palette and of the adapted dark one, color for color', () => {
  for (const { type } of VISION_OPTIONS.filter((option) => option.type !== null)) {
    if (type === null) continue;
    const drawn = palettes(simulatedSpec(spec, type));
    expect(drawn.stroke).toEqual(
      light.colors.categorical.map((color, index) => ({
        light: simulateColorBlindness(color, type),
        dark: simulateColorBlindness(dark.colors.categorical[index] ?? color, type),
      })),
    );
    expect(drawn.fill).toEqual(
      light.colors.categoricalFill.map((color, index) => ({
        light: simulateColorBlindness(color, type),
        dark: simulateColorBlindness(dark.colors.categoricalFill[index] ?? color, type),
      })),
    );
  }
});

it('changes nothing but the palettes, and does not touch the spec it was given', () => {
  const before = structuredClone(spec);
  const simulated = simulatedSpec(spec, 'protanopia');
  expect(spec).toEqual(before);
  expect({ ...simulated, theme: undefined }).toEqual({ ...spec, theme: undefined });
  expect({ ...simulated.theme, colors: undefined }).toEqual({ ...spec.theme, colors: undefined });
});
