/** Self-contained theme files in library backups; restores always preserve existing themes. */
import { ProjectFormatError } from '@openstudio/core/errors';
import { builtInTheme } from '@openstudio/core/theme/built-in';
import { parseTheme } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { StoreFullError, StoreUnavailableError } from '@openstudio/library/errors';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from '@openstudio/library/theme-errors';
import type { ThemeStore } from '@openstudio/library/theme-types';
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
  missingFonts?: string[];
  reason: string;
}

/** Exports stored themes, preserving unreadable bodies and reporting unavailable font files. */
export async function themeBackupEntries(store: ThemeStore): Promise<{
  entries: ThemeBackupEntry[];
  failed: ThemeBackupFailure[];
}> {
  const entries: ThemeBackupEntry[] = [];
  const failed: ThemeBackupFailure[] = [];
  let records: Awaited<ReturnType<ThemeStore['list']>>;
  try {
    records = await store.list();
  } catch (cause) {
    return {
      entries,
      failed: [
        {
          name: 'Themes',
          reason: `The themes could not be backed up: ${reason(cause, 'backed up')}`,
        },
      ],
    };
  }
  for (const { meta, body } of records) {
    if (meta.status !== 'ok') {
      entries.push({ name: `themes/${meta.id}.raw.json`, bytes: new TextEncoder().encode(body) });
      continue;
    }
    try {
      const theme = parseTheme(JSON.parse(body));
      let file: ThemeBackupEntry;
      try {
        file = await exportThemeFile(store, theme);
      } catch (cause) {
        if (!(cause instanceof ThemeAssetMissingError)) throw cause;
        const missing = new Set(cause.assetIds);
        const fonts = theme.fonts.filter((font) => !missing.has(font.assetId));
        const missingFonts = [
          ...new Set(
            theme.fonts.filter((font) => missing.has(font.assetId)).map((font) => font.family),
          ),
        ];
        file = await exportThemeFile(store, { ...theme, fonts });
        failed.push({
          name: meta.name,
          missingFonts,
          reason: `“${meta.name}” was backed up without ${missingFonts.join(', ')}. ${cause.assetIds.length === 1 ? 'The font file is missing.' : 'The font files are missing.'}`,
        });
      }
      entries.push({ ...file, name: `themes/${file.name}` });
    } catch (cause) {
      failed.push({
        name: meta.name,
        reason: `“${meta.name}” could not be backed up: ${reason(cause, 'backed up')}`,
      });
    }
  }
  try {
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
  } catch (cause) {
    failed.push({
      name: 'Theme default',
      reason: `The default theme could not be backed up: ${reason(cause, 'backed up')}`,
    });
  }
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

function reason(cause: unknown, action = 'imported'): string {
  if (
    cause instanceof ProjectFormatError ||
    cause instanceof StoreFullError ||
    cause instanceof StoreUnavailableError ||
    cause instanceof ThemeAssetMissingError ||
    cause instanceof StaleThemeError ||
    cause instanceof ThemeNotAllowedError ||
    cause instanceof ThemeNotFoundError
  )
    return cause.message;
  console.error(`The theme file could not be ${action}.`, cause);
  return `This theme file could not be ${action}. Try again.`;
}

/** Reads theme entries through the theme service, copies collisions, and adopts a browser default only when absent. */
export async function restoreThemeEntries(
  store: ThemeStore,
  entries: readonly ThemeBackupEntry[],
): Promise<{
  imported: StudioTheme[];
  copied: { from: string; to: string }[];
  identical: string[];
  failed: ThemeBackupFailure[];
}> {
  const imported: StudioTheme[] = [];
  const copied: { from: string; to: string }[] = [];
  const identical: string[] = [];
  const failed: ThemeBackupFailure[] = [];
  const restored = new Map<string, string>();
  const defaults: ThemeBackupEntry[] = [];
  for (const entry of entries) {
    if (entry.name.endsWith('.raw.json')) {
      failed.push({
        name: entry.name,
        reason: `“${rawName(entry)}” could not be read when this backup was made.`,
      });
      continue;
    }
    if (entry.name === 'themes/default.json') {
      defaults.push(entry);
      continue;
    }
    try {
      const theme = await readThemeFile(entry.bytes);
      const plan = await planThemeImport(store, theme);
      if (plan.kind === 'same') {
        identical.push(theme.name);
        restored.set(theme.id, theme.id);
        continue;
      }
      const result = await importTheme(store, plan, plan.kind === 'collision' ? 'copy' : 'add');
      imported.push(result.theme);
      restored.set(theme.id, result.theme.id);
      if (plan.kind === 'collision') copied.push({ from: theme.name, to: result.theme.name });
    } catch (cause) {
      failed.push({ name: entry.name, reason: reason(cause) });
    }
  }
  for (const entry of defaults) {
    if (store.kind === 'http') continue;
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
      const opened = builtInTheme(id) || restored.has(id) ? await openTheme(store, target) : null;
      if (!opened || (opened.kind !== 'built-in' && opened.kind !== 'stored')) {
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
  return { imported, copied, identical, failed };
}

function rawName(entry: ThemeBackupEntry): string {
  const id =
    entry.name
      .split('/')
      .at(-1)
      ?.replace(/\.raw\.json$/, '') ?? entry.name;
  try {
    const value: unknown = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(entry.bytes),
    );
    return value &&
      typeof value === 'object' &&
      'name' in value &&
      typeof value.name === 'string' &&
      value.name.trim()
      ? value.name
      : id;
  } catch {
    // Raw recovery entries can be invalid JSON or UTF-8; the filename retains their id.
    return id;
  }
}
