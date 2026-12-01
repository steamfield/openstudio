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
 * dark mode kept, and `spec.watermark` set from `theme.footer.attribution`.
 */
export function withTheme(project: StudioProject, theme: ThemeInput): StudioProject {
  return {
    ...project,
    spec: { ...project.spec, theme: theme.config, watermark: theme.footer.attribution },
    theme: { ...project.theme, ref: { id: theme.id, name: theme.name } },
  };
}

/** Compares resolved light and dark appearance, so sparse legacy Clarity stays current. */
export function themeIsCurrent(project: StudioProject, theme: ThemeInput): boolean {
  const current = resolveTheme(project.spec.theme);
  const expected = resolveTheme(theme.config);
  // Only public ResolvedTheme fields describe the drawing; future engine metadata is ignored.
  const rendered = ({
    colors,
    fonts,
    spacing,
    chrome,
    rule,
    borderRadius,
    isDark,
    seriesStrategy,
  }: ResolvedTheme) => ({
    colors,
    fonts,
    spacing,
    chrome,
    rule,
    borderRadius,
    isDark,
    seriesStrategy,
  });
  return sameJson(
    [rendered(current), rendered(adaptTheme(current))],
    [rendered(expected), rendered(adaptTheme(expected))],
  );
}
