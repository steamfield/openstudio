/** A chart's relation to a theme: which theme it follows, applying one, and whether it is current. */

import { adaptTheme, resolveTheme } from '@opendata-ai/openchart-core';
import { sameRows } from '../document';
import type { StudioProject } from '../project';
import { CLARITY_SNAPSHOT } from './built-in';
import type { ChartTheme, ThemeInput } from './types';

/**
 * The chart's theme field: `project.theme` when present; else a ref to Clarity when `spec.theme`
 * deep-equals CLARITY_SNAPSHOT; else an empty object (the spec carries its own theme).
 */
export function chartTheme(project: StudioProject): ChartTheme {
  if (project.theme !== undefined) return project.theme;
  return sameRows([{ theme: project.spec.theme }], [{ theme: CLARITY_SNAPSHOT }])
    ? { ref: { id: 'clarity', name: 'Clarity' } }
    : {};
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
  // Engine bookkeeping records authored input, not the drawing it resolves to.
  const rendered = ({ _authored: _a, _tokenPairs: _p, ...resolved }: typeof current) => resolved;
  return sameRows(
    [rendered(current), rendered(adaptTheme(current))],
    [rendered(expected), rendered(adaptTheme(expected))],
  );
}
