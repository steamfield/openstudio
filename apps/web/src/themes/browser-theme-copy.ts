/** Copies this browser's stored themes into a server library once per host. */
import { parseTheme } from '@openstudio/core/theme/parse';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { openThemeStore } from '../store/open-theme-store';
import { restoreThemeEntries, themeBackupEntries } from './theme-backup';
import { planThemeImport } from './theme-library';

/** Counts readable browser themes that are not already unchanged on the server.
 * @throws StoreUnavailableError when reading either library fails.
 * @throws ThemeFormatError or SyntaxError when a readable browser record is invalid.
 * @throws Error when opening browser storage or planning an import fails.
 */
export async function browserThemesToCopy(
  to: ThemeStore,
  open = openThemeStore,
): Promise<{ store: ThemeStore; count: number } | null> {
  const { themes: store, themesUnavailableReason } = await open();
  if (themesUnavailableReason !== null) return null;
  const records = (await store.list()).filter(({ meta }) => meta.status === 'ok');
  if (!records.length) return null;
  const plans = await Promise.all(
    records.map(({ body }) => planThemeImport(to, parseTheme(JSON.parse(body)))),
  );
  return { store, count: plans.filter(({ kind }) => kind !== 'same').length };
}

/** Restores browser themes without changing the server's default.
 * @throws Error when the backup or restore cannot complete.
 */
export async function copyBrowserThemes(from: ThemeStore, to: ThemeStore) {
  const backup = await themeBackupEntries(from);
  const result = await restoreThemeEntries(
    to,
    backup.entries.filter(({ name }) => name !== 'themes/default.json'),
  );
  return { ...result, failed: [...backup.failed, ...result.failed] };
}

/** Reads whether this browser has answered the offer for this host. */
export function themeCopySettled(host: string): boolean {
  try {
    return localStorage.getItem(`openstudio.themeCopy.${host}`) !== null;
  } catch (cause) {
    console.warn('This browser could not read its theme copy choice.', cause);
    return false;
  }
}

/** Records a completed copy or a declined offer for this host. */
export function settleThemeCopy(host: string): void {
  try {
    localStorage.setItem(`openstudio.themeCopy.${host}`, '1');
  } catch (cause) {
    console.warn('This browser could not keep its theme copy choice.', cause);
  }
}
