/** A chart's relation to a theme: which theme it follows, applying one, and whether it is current. */

import { adaptTheme, type ResolvedTheme, resolveTheme } from '@opendata-ai/openchart-core';
import { sameJson } from '../document';
import type { StudioProject } from '../project';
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

/**
 * The project with `theme.config` as its whole `spec.theme`, `theme.ref` naming the theme, its
 * dark mode kept, and `spec.watermark` set from `theme.footer.attribution`. A logo override
 * survives only when the incoming theme has a logo.
 */
export function withTheme(project: StudioProject, theme: ThemeInput): StudioProject {
  let spec = project.spec;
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

/** Compares resolved light and dark appearance, so sparse legacy Clarity stays current. */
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
