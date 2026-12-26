/** Writes a local folder's `openstudio.json` and opens the app on a folder that has one. */

import type { StudioTheme } from '@openstudio/core/theme/types';
import { FOLDER_SETTINGS_FILE, type FolderSettings } from '@openstudio/library/folder-settings';
import { expect } from 'vitest';
import type { LocalServer } from './local-server';
import { renderStudio } from './studio';
import { herald } from './theme-editor';

/** A theme with dark colors, as a site with a dark mode exports it. */
export const house: StudioTheme = {
  ...herald,
  id: 'house',
  name: 'House',
  config: {
    colors: { text: { light: '#111111', dark: '#eeeeee' }, categorical: ['#135724', '#246813'] },
  },
};

/** Settings with the theme itself in place of its file's path. */
export type FolderFixture = Omit<FolderSettings, 'theme'> & { theme?: StudioTheme };

/** Writes the settings and their theme file, then waits until the server serves them. */
export async function writeFolderSettings(
  local: LocalServer | undefined,
  { theme, ...rest }: FolderFixture,
): Promise<void> {
  if (!local) throw new Error('Folder settings need a local server.');
  const settings: FolderSettings = { ...rest, ...(theme && { theme: `${theme.id}.theme.json` }) };
  if (theme) await local.writeFile(`${theme.id}.theme.json`, JSON.stringify(theme));
  await local.writeFile(FOLDER_SETTINGS_FILE, JSON.stringify(settings));
  await expect
    .poll(async () => (await local.request('/folder-settings')).json())
    .toEqual({ settings, theme: theme ?? null, problem: null });
}

/** Opens the app on a folder that already has `settings`. */
export function renderFolder(
  settings: FolderFixture,
  options: Omit<NonNullable<Parameters<typeof renderStudio>[0]>, 'store' | 'beforeMount'> = {},
) {
  return renderStudio({
    ...options,
    store: 'local',
    beforeMount: (local) => writeFolderSettings(local, settings),
  });
}
