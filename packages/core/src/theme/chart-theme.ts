/** A chart's relation to a theme: which theme it follows, applying one, and whether it is current. */

import {
  adaptTheme,
  type ChartSpec,
  type ResolvedTheme,
  resolveTheme,
} from '@opendata-ai/openchart-core';
import { sameJson } from '../document';
import type { StudioProject } from '../project';
import { chartOf } from '../spec-kind';
import { CLARITY_SNAPSHOT } from './built-in';
import type { ChartTheme, ThemeInput } from './types';

/**
 * Keeps an explicit ref. Without a ref, infers Clarity when `spec.theme` deep-equals
 * CLARITY_SNAPSHOT, retaining dark mode and unknown project theme fields.
 */
export function chartTheme(project: StudioProject): ChartTheme {
  if (project.theme?.ref !== undefined) return project.theme;
  return sameJson(project.spec.theme, CLARITY_SNAPSHOT)
    ? { ...project.theme, ref: { id: 'clarity', name: 'Clarity' } }
    : (project.theme ?? {});
}

/** Removes a fixed mark color when changing the palette or switching color modes. */
export function withoutMarkPaint(mark: ChartSpec['mark']): ChartSpec['mark'] {
  if (typeof mark === 'string') return mark;
  const next = { ...mark };
  delete next.fill;
  delete next.stroke;
  if ('color' in next) delete next.color;
  return next;
}

/** A theme replaces fixed paint and category palettes. Numeric and conditional colors encode data. */
export function hasChartColorOverrides(chart: ChartSpec): boolean {
  const { color } = chart.encoding;
  const mark = chart.mark;
  if (
    typeof mark !== 'string' &&
    (mark.fill !== undefined ||
      mark.stroke !== undefined ||
      ('color' in mark && mark.color !== undefined))
  )
    return true;
  if (!color) return false;
  if (!('field' in color)) return 'value' in color && !('condition' in color);
  return (
    (color.type === 'nominal' || color.type === 'ordinal') &&
    (color.scale?.range !== undefined || color.scale?.scheme !== undefined)
  );
}

function resetChartColors(chart: ChartSpec): ChartSpec {
  if (!hasChartColorOverrides(chart)) return chart;
  const encoding = { ...chart.encoding };
  const { color } = encoding;
  if (color && 'field' in color) {
    if ((color.type === 'nominal' || color.type === 'ordinal') && color.scale) {
      const { range: _range, scheme: _scheme, ...scale } = color.scale;
      encoding.color = { ...color, scale };
    }
  } else if (color && !('condition' in color)) delete encoding.color;
  const next = { ...chart };
  next.mark = withoutMarkPaint(chart.mark);
  next.encoding = encoding;
  return next;
}

/**
 * Apply the theme snapshot, reference and attribution together, clearing author-set chart
 * colors but keeping dark mode. A logo override survives only if the new theme has a logo.
 */
export function withTheme(project: StudioProject, theme: ThemeInput): StudioProject {
  const chart = chartOf(project.spec);
  let spec = chart ? resetChartColors(chart) : project.spec;
  if (!theme.config.logo && spec.chrome?.logo !== undefined) {
    const { logo: _logo, ...chrome } = spec.chrome;
    const { chrome: _chrome, ...rest } = spec;
    spec = Object.keys(chrome).length ? { ...rest, chrome } : rest;
  }
  return {
    ...project,
    spec: { ...spec, theme: theme.config, watermark: theme.footer.attribution },
    theme: { ...project.theme, ref: { id: theme.id, name: theme.name } },
  };
}

/** Public resolved theme fields that describe the light and dark drawing. */
export const RENDERED_THEME_KEYS = [
  'colors',
  'fonts',
  'spacing',
  'chrome',
  'rule',
  'borderRadius',
  'isDark',
  'seriesStrategy',
  'locale',
  'logo',
] as const satisfies readonly (keyof ResolvedTheme)[];

/** Compares resolved light and dark appearance, so the compact default stays current. */
export function themeIsCurrent(project: StudioProject, theme: ThemeInput): boolean {
  const current = resolveTheme(project.spec.theme);
  const expected = resolveTheme(theme.config);
  const rendered = (theme: ResolvedTheme) =>
    Object.fromEntries(RENDERED_THEME_KEYS.map((key) => [key, theme[key]]));
  return sameJson(
    [rendered(current), rendered(adaptTheme(current))],
    [rendered(expected), rendered(adaptTheme(expected))],
  );
}
