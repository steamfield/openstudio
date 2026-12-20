/**
 * Copies the stored theme a chart follows, with its uploaded font files, from one theme store into
 * another. It goes through the theme import rules, so it only ever adds: a theme already on the
 * destination is kept as it is, and a different theme under the same id is refused.
 */
import type { StudioProject } from '@openstudio/core/project';
import { builtInTheme } from '@openstudio/core/theme/built-in';
import { chartTheme } from '@openstudio/core/theme/chart-theme';
import type { ThemeStore } from '@openstudio/library/theme-types';
import {
  exportThemeFile,
  importTheme,
  openTheme,
  planThemeImport,
  readThemeFile,
} from './theme-library';

/** What happened to the chart's theme during a copy. */
export type ThemeTransfer =
  /** The chart follows a built-in theme or none, so nothing needed copying. */
  | { kind: 'none' }
  /** The theme and its fonts were added to the destination. */
  | { kind: 'copied'; name: string }
  /** The destination already held the same theme. */
  | { kind: 'present'; name: string }
  /** The chart names a theme the source no longer holds; its look travels in the chart alone. */
  | { kind: 'missing'; name: string };

/** A theme that cannot be copied without replacing or misreading what is stored. */
export class ThemeTransferRefusedError extends Error {
  override name = 'ThemeTransferRefusedError';
}

/**
 * Copies the theme `project` follows from `from` to `to`, font files included.
 *
 * @throws {ThemeTransferRefusedError} When the source theme is unreadable, or `to` holds a
 * different theme under the same id.
 * @throws {ThemeAssetMissingError} When the source theme names a font file it no longer stores.
 * @throws {StoreUnavailableError | StoreFullError | ThemeNotAllowedError | StaleThemeError} When
 * either store cannot read or save the theme.
 */
export async function transferChartTheme(
  from: ThemeStore,
  to: ThemeStore,
  project: StudioProject,
): Promise<ThemeTransfer> {
  const ref = chartTheme(project).ref;
  if (!ref || builtInTheme(ref.id)) return { kind: 'none' };
  const opened = await openTheme(from, ref.id);
  if (opened.kind === 'missing') return { kind: 'missing', name: ref.name };
  if (opened.kind !== 'stored')
    throw new ThemeTransferRefusedError(
      `The theme “${ref.name}” can’t be read in this browser, so the chart was not copied. Choose another theme for the chart and try again.`,
    );
  // A theme file carries the font bytes, so the import below writes the same files the source holds.
  const file = await exportThemeFile(from, opened.theme);
  const plan = await planThemeImport(to, await readThemeFile(file.bytes));
  if (plan.kind === 'same') return { kind: 'present', name: plan.theme.name };
  if (plan.kind === 'collision')
    throw new ThemeTransferRefusedError(
      `Your account already has a different theme called “${plan.existing?.name ?? plan.theme.name}” with the same id. Duplicate “${plan.theme.name}” in this browser, apply the copy to the chart, then try again.`,
    );
  const imported = await importTheme(to, plan, 'add');
  return { kind: 'copied', name: imported.theme.name };
}
