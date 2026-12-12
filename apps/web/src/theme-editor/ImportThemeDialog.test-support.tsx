/** Shared helpers for the theme import dialog browser tests: the Herald fixtures, the file upload and the missing-theme opener. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { expect } from 'vitest';
import { renderStudio } from '../test/studio';
import { themeFileInput } from '../test/theme-import';

export async function upload(studio: Awaited<ReturnType<typeof renderStudio>>, value: unknown) {
  const dialog = studio.getByRole('dialog', { name: 'Import theme', exact: true });
  const label = dialog.getByRole('button', { name: 'Choose another file', exact: true }).elements()
    .length
    ? 'Choose another file'
    : 'Choose a file';
  const input = await themeFileInput(dialog, label);
  await studio.userEvent.upload(
    input,
    new File([JSON.stringify(value)], 'herald.theme.json', { type: 'application/json' }),
  );
  return dialog;
}

export const herald = { ...BUILT_IN_THEMES[0], id: 'herald', name: 'Herald' };

export const changed = { ...herald, name: 'Changed Herald' };

export async function openMissing(stored: (typeof herald)[] = []) {
  const missing = { ...herald, id: 'missing', name: 'Missing' };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(revenueSpec), missing),
    themes: { stored },
  });
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await expect
    .element(section.getByText('Theme not in this browser', { exact: true }))
    .toBeVisible();
  await section.getByRole('button', { name: 'Import theme', exact: true }).click();
  return studio;
}
