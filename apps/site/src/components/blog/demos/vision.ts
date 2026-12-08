/**
 * Color-vision simulation for a blog figure: the chart's drawn palette run
 * through OpenChart's own `simulateColorBlindness`, the function the theme
 * editor's palette flags are built on (`checkPaletteDistinguishability`), so
 * the page and the editor agree about which colors are too close.
 */
import {
  adaptTheme,
  type ColorBlindnessType,
  resolveTheme,
  simulateColorBlindness,
  type TokenValue,
} from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '../../../lib/studio-demo';

/** The radiogroup's accessible name. */
export const VISION_GROUP_LABEL = 'Color vision';

/** The options, in the order the control lists them; Typical is the chart as drawn. */
export const VISION_OPTIONS: readonly { label: string; type: ColorBlindnessType | null }[] = [
  { label: 'Typical', type: null },
  { label: 'Protanopia', type: 'protanopia' },
  { label: 'Deuteranopia', type: 'deuteranopia' },
  { label: 'Tritanopia', type: 'tritanopia' },
];

/**
 * `spec` with its categorical palettes (stroke and fill) replaced by how `type`
 * sees them, as light and dark pairs so a dark page shows the simulation of its
 * own dark palette. Colors the palette does not own (a highlight set on one
 * mark) are left as authored; `type` null returns `spec` itself.
 *
 * A chart that names its series colors itself, in `encoding.color.scale.range`, has no use for the
 * palette, so that range is simulated too (as one color per series: the page's dark mode adapts
 * it afterwards, as it does the authored one).
 */
export function simulatedSpec(spec: SupportedSpec, type: ColorBlindnessType | null): SupportedSpec {
  if (type === null) return spec;
  const light = resolveTheme(spec.theme);
  const dark = adaptTheme(light);
  const pair = (mode: 'categorical' | 'categoricalFill'): TokenValue[] =>
    light.colors[mode].map((color, index) => ({
      light: simulateColorBlindness(color, type),
      dark: simulateColorBlindness(dark.colors[mode][index] ?? color, type),
    }));
  const colors =
    typeof spec.theme?.colors === 'object' && !Array.isArray(spec.theme.colors)
      ? spec.theme.colors
      : {};
  const simulated = {
    ...spec,
    theme: {
      ...spec.theme,
      colors: {
        ...colors,
        categorical: pair('categorical'),
        categoricalFill: pair('categoricalFill'),
      },
    },
  } as SupportedSpec;
  return withSimulatedRange(simulated, type);
}

/** `spec` with the colors of its `encoding.color.scale.range`, when it has one, as `type` sees them. */
function withSimulatedRange(spec: SupportedSpec, type: ColorBlindnessType): SupportedSpec {
  if ('type' in spec) return spec;
  const color = spec.encoding?.color;
  const range = color && 'scale' in color ? color.scale?.range : undefined;
  if (!color || !('scale' in color) || !color.scale || !Array.isArray(range)) return spec;
  return {
    ...spec,
    encoding: {
      ...spec.encoding,
      color: {
        ...color,
        scale: {
          ...color.scale,
          range: range.map((entry) =>
            typeof entry === 'string' ? simulateColorBlindness(entry, type) : entry,
          ),
        },
      },
    },
  } as SupportedSpec;
}
