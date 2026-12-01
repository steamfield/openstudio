/** A chart's relation to a theme: which theme it follows, applying one, and whether it is current. */

import type { StudioProject } from '../project';
import type { ChartTheme, ThemeInput } from './types';

/**
 * The chart's theme field: `project.theme` when present; else a ref to Clarity when `spec.theme`
 * deep-equals CLARITY_SNAPSHOT; else an empty object (the spec carries its own theme).
 */
export function chartTheme(_project: StudioProject): ChartTheme {
  throw new Error('not implemented');
}

/**
 * The project with `theme.config` as its whole `spec.theme`, `theme.ref` naming the theme, its
 * dark mode kept, and `spec.watermark` set from `theme.footer.attribution`.
 */
export function withTheme(_project: StudioProject, _theme: ThemeInput): StudioProject {
  throw new Error('not implemented');
}

/** Whether the chart's `spec.theme` deep-equals the theme's config; the theme's name is ignored. */
export function themeIsCurrent(_project: StudioProject, _theme: ThemeInput): boolean {
  throw new Error('not implemented');
}
