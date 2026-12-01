/** Self-contained theme files in library backups; restores always preserve existing themes. */
import { ProjectFormatError } from '@openstudio/core/errors';
import { parseTheme } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { StoreFullError, StoreUnavailableError } from '@openstudio/library/errors';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
} from '../store/theme-errors';
import type { ThemeStore } from '../store/theme-types';
import {
  exportThemeFile,
  importTheme,
  openTheme,
  planThemeImport,
  readThemeFile,
  setDefaultTheme,
} from './theme-library';

export interface ThemeBackupEntry {
  name: string;
  bytes: Uint8Array;
}
export interface ThemeBackupFailure {
  name: string;
  reason: string;
}

/** Exports stored themes, preserving unreadable bodies and reporting unavailable font files. */
export async function themeBackupEntries(store: ThemeStore): Promise<{
  entries: ThemeBackupEntry[];
  failed: ThemeBackupFailure[];
}> {
  const entries: ThemeBackupEntry[] = [];
  const failed: ThemeBackupFailure[] = [];
  for (const { meta, body } of await store.list()) {
    if (meta.status !== 'ok') {
      entries.push({ name: `themes/${meta.id}.raw.json`, bytes: new TextEncoder().encode(body) });
      continue;
    }
    try {
      const file = await exportThemeFile(store, parseTheme(JSON.parse(body)));
      entries.push({ ...file, name: `themes/${file.name}` });
    } catch (cause) {
      if (!(cause instanceof ThemeAssetMissingError)) throw cause;
      failed.push({
        name: meta.name,
        reason: `“${meta.name}” could not be backed up: ${cause.message}`,
      });
    }
  }
  entries.push({
    name: 'themes/default.json',
    bytes: new TextEncoder().encode(
      JSON.stringify({
        format: 'openstudio-theme-default',
        version: 1,
        id: await store.getDefaultId(),
      }),
    ),
  });
  return { entries, failed };
}

function defaultId(bytes: Uint8Array): string | null {
  const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (
    !value ||
    typeof value !== 'object' ||
    !('format' in value) ||
    value.format !== 'openstudio-theme-default' ||
    !('version' in value) ||
    value.version !== 1 ||
    !('id' in value) ||
    !(value.id === null || (typeof value.id === 'string' && /^[a-z0-9-]+$/.test(value.id)))
  )
    throw new ProjectFormatError('This file is not a supported theme default.');
  return value.id;
}

function reason(cause: unknown): string {
  if (
    cause instanceof ProjectFormatError ||
    cause instanceof StoreFullError ||
    cause instanceof StoreUnavailableError ||
    cause instanceof ThemeAssetMissingError ||
    cause instanceof StaleThemeError ||
    cause instanceof ThemeNotAllowedError
  )
    return cause.message;
  console.error('Could not restore a theme file.', cause);
  return 'This theme file could not be imported. Try again.';
}

/** Reads theme entries through the theme service, copies collisions, and adopts a default only when absent. */
export async function restoreThemeEntries(
  store: ThemeStore,
  entries: readonly ThemeBackupEntry[],
): Promise<{
  imported: StudioTheme[];
  copied: string[];
  failed: ThemeBackupFailure[];
}> {
  const imported: StudioTheme[] = [];
  const copied: string[] = [];
  const failed: ThemeBackupFailure[] = [];
  const restored = new Map<string, string>();
  const defaults: ThemeBackupEntry[] = [];
  for (const entry of entries) {
    if (entry.name === 'themes/default.json') {
      defaults.push(entry);
      continue;
    }
    try {
      const theme = await readThemeFile(entry.bytes);
      const plan = await planThemeImport(store, theme);
      if (plan.kind === 'same') {
        restored.set(theme.id, theme.id);
        continue;
      }
      const result = await importTheme(store, plan, plan.kind === 'collision' ? 'copy' : 'add');
      imported.push(result.theme);
      restored.set(theme.id, result.theme.id);
      if (plan.kind === 'collision') copied.push(theme.name);
    } catch (cause) {
      failed.push({ name: entry.name, reason: reason(cause) });
    }
  }
  for (const entry of defaults) {
    let id: string | null;
    try {
      id = defaultId(entry.bytes);
    } catch {
      failed.push({ name: entry.name, reason: 'This file is not a supported theme default.' });
      continue;
    }
    try {
      if (id === null || (await store.getDefaultId()) !== null) continue;
      const target = restored.get(id) ?? id;
      const opened = await openTheme(store, target);
      if (opened.kind !== 'built-in' && opened.kind !== 'stored') {
        failed.push({
          name: entry.name,
          reason: `The default theme “${id}” is not available. The current default was kept.`,
        });
        continue;
      }
      await setDefaultTheme(store, target);
    } catch (cause) {
      failed.push({ name: entry.name, reason: reason(cause) });
    }
  }
  return { imported, copied, failed };
}
