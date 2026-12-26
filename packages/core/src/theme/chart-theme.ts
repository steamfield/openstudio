/** A chart's relation to a theme: which theme it follows, applying one, and whether it is current. */

import {
  adaptTheme,
  type ChartSpec,
  type ResolvedTheme,
  resolveTheme,
} from '@opendata-ai/openchart-core';
import { sameJson } from '../document';
import type { StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { CLARITY_SNAPSHOT } from './built-in';
import type { ChartTheme, StartingTheme, StudioTheme, ThemeInput } from './types';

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

/** `spec` with the theme's brand line, or with none when the theme has none. */
function withBrand(spec: SupportedSpec, brand: string | undefined): SupportedSpec {
  if (brand !== undefined) return { ...spec, chrome: { ...spec.chrome, brand } };
  if (spec.chrome?.brand === undefined) return spec;
  const { brand: _brand, ...chrome } = spec.chrome;
  const { chrome: _chrome, ...rest } = spec;
  return Object.keys(chrome).length ? { ...rest, chrome } : rest;
}

/**
 * Apply the theme snapshot, reference, attribution and brand line together, clearing author-set
 * chart colors but keeping dark mode. A logo override survives only if the new theme has a logo,
 * and a brand line only if the new theme has one.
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
    spec: {
      ...withBrand(spec, theme.footer.brand),
      theme: theme.config,
      watermark: theme.footer.attribution,
    },
    theme: { ...project.theme, ref: { id: theme.id, name: theme.name } },
  };
}

/** A project started from data rather than opened, in the theme and dark mode new charts take. */
export function startedInTheme(project: StudioProject, theme: StartingTheme): StudioProject {
  const themed = withTheme(project, theme);
  return theme.darkMode === undefined
    ? themed
    : { ...themed, theme: { ...themed.theme, darkMode: theme.darkMode } };
}

/** Whether a theme sets any color for dark mode, so a chart in it is meant to be seen there too. */
export function hasDarkColors(config: ThemeInput['config']): boolean {
  const setsDark = (value: unknown): boolean =>
    Array.isArray(value)
      ? value.some(setsDark)
      : isPlainObject(value) &&
        (typeof value.dark === 'string' || Object.values(value).some(setsDark));
  return setsDark(config.colors) || setsDark(config.chrome) || setsDark(config.rule);
}

/**
 * A stored theme as new charts start in it. A theme file may carry keys this build doesn't know,
 * so only the ones it does are passed on.
 */
export function startingTheme({ id, name, config, footer }: StudioTheme): StartingTheme {
  return { id, name, config, footer };
}

/** A folder's theme as new charts start in it: one with dark colors was made for a site with a dark mode. */
export function folderStartingTheme(theme: StudioTheme): StartingTheme {
  const starting = startingTheme(theme);
  return hasDarkColors(theme.config) ? { ...starting, darkMode: 'auto' } : starting;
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

/**
 * Compares resolved light and dark appearance, so the compact default stays current, and the brand
 * line. A theme without one says nothing about a line the chart already has.
 */
export function themeIsCurrent(project: StudioProject, theme: ThemeInput): boolean {
  const { brand } = theme.footer;
  if (brand !== undefined && project.spec.chrome?.brand !== brand) return false;
  const current = resolveTheme(project.spec.theme);
  const expected = resolveTheme(theme.config);
  const rendered = (theme: ResolvedTheme) =>
    Object.fromEntries(RENDERED_THEME_KEYS.map((key) => [key, theme[key]]));
  return sameJson(
    [rendered(current), rendered(adaptTheme(current))],
    [rendered(expected), rendered(adaptTheme(expected))],
  );
}
