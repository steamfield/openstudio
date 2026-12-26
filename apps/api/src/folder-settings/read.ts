/** Reads the settings and exported theme a chart folder shares with the editor and agents. */

import { constants } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, sep, win32 } from 'node:path';
import { parseTheme, ThemeFormatError } from '@openstudio/core/theme/parse';
import { BUILT_IN_IDS, type StudioTheme } from '@openstudio/core/theme/types';
import { FONT_FILES } from '@openstudio/fonts';
import {
  FOLDER_SETTINGS_FILE,
  FolderOnServerError,
  FolderSettingsError,
  type FolderSettingsState,
  NO_FOLDER_SETTINGS,
  parseFolderSettings,
} from '@openstudio/library/folder-settings';
import { hasCode } from '../file-store/io';
import { families } from '../mcp/render';

const MAX_THEME_FILE_BYTES = 12 * 1024 * 1024;
const bundled = new Set(FONT_FILES.map(({ family }) => family.toLowerCase()));

function unreadable(name: string, cause?: unknown) {
  const message =
    name === FOLDER_SETTINGS_FILE
      ? "OpenStudio can't read openstudio.json. Check the file and its permissions."
      : `openstudio.json: OpenStudio can't read ${name}. Check the file and its permissions.`;
  return new FolderSettingsError(message, { cause });
}

function outside(name: string): never {
  throw new FolderSettingsError(
    name === FOLDER_SETTINGS_FILE
      ? 'openstudio.json must be inside this folder.'
      : 'openstudio.json: "theme" must be inside this folder.',
  );
}

/**
 * Resolves a folder-relative name for both reading and watching. Missing files have no stamp.
 * @param root The real path of the served folder.
 * @throws {FolderSettingsError} When the path escapes the folder or cannot be read.
 * @throws {Error} For unexpected filesystem errors.
 */
export async function folderFile(root: string, name: string) {
  if (win32.isAbsolute(name) || name.split(/[\\/]/).includes('..') || name.includes('\0'))
    outside(name);
  try {
    const path = await realpath(join(root, name));
    const local = relative(root, path);
    if (isAbsolute(local) || local === '..' || local.startsWith(`..${sep}`)) outside(name);
    const info = await stat(path, { bigint: true });
    if (!info.isFile()) throw unreadable(name);
    return { path, size: info.size, ino: info.ino, changed: info.ctimeNs, modified: info.mtimeNs };
  } catch (cause) {
    if (hasCode(cause, 'ENOENT')) return null;
    if (cause instanceof Error && 'code' in cause) throw unreadable(name, cause);
    throw cause;
  }
}

function checkSize(name: string, bytes: number | bigint) {
  if (name !== FOLDER_SETTINGS_FILE && bytes > MAX_THEME_FILE_BYTES)
    throw new ThemeFormatError('This file is too large to be a theme file.');
}

async function fileText(root: string, name: string): Promise<string | null> {
  const file = await folderFile(root, name);
  if (!file) return null;
  checkSize(name, file.size);
  try {
    const bytes = await readFile(file.path, { flag: constants.O_RDONLY | constants.O_NOFOLLOW });
    checkSize(name, bytes.byteLength);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (cause) {
    if (hasCode(cause, 'ENOENT')) return null;
    if (cause instanceof ThemeFormatError) throw cause;
    throw unreadable(name, cause);
  }
}

function missingFamily({ config }: StudioTheme): string | undefined {
  const stacks = [
    config.fonts?.family,
    ...Object.values(config.chrome ?? {}).map((part) => part?.fontFamily),
  ];
  for (const stack of stacks) {
    const first = stack && families(stack)[0];
    if (first && !bundled.has(first.toLowerCase())) return first;
  }
}

function themeFromText(text: string): StudioTheme {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    throw new ThemeFormatError(
      'This file is not a theme file. Choose a .theme.json file exported from OpenStudio.',
      { cause },
    );
  }
  return parseTheme(value);
}

async function readTheme(root: string, name: string) {
  const label = `openstudio.json: ${name}`;
  try {
    const text = await fileText(root, name);
    if (text === null)
      throw new FolderSettingsError(`${label} isn't there. New charts use the default theme.`);
    const theme = themeFromText(text);
    if (BUILT_IN_IDS.some((id) => id === theme.id))
      throw new FolderSettingsError(`${label} has the id of a built-in theme. Give it another id.`);
    const family = missingFamily(theme);
    const problem = family
      ? `${label} uses ${family}, which OpenStudio doesn't have. Charts draw in a fallback font.`
      : null;
    return { theme, problem };
  } catch (cause) {
    if (cause instanceof ThemeFormatError)
      return { theme: null, problem: `${label}: ${cause.message}` };
    if (cause instanceof FolderSettingsError) return { theme: null, problem: cause.message };
    throw cause;
  }
}

/**
 * Reads a folder's current defaults. A damaged theme leaves the other settings intact.
 * @throws {FolderOnServerError} When the folder names a server.
 * @throws {Error} When the folder itself is unavailable or an unexpected error occurs.
 */
export async function readFolderSettings(folder: string): Promise<FolderSettingsState> {
  const root = await realpath(folder);
  try {
    const text = await fileText(root, FOLDER_SETTINGS_FILE);
    if (text === null) return NO_FOLDER_SETTINGS;
    const settings = parseFolderSettings(text);
    if (!settings.theme) return { ...NO_FOLDER_SETTINGS, settings };
    return { settings, ...(await readTheme(root, settings.theme)) };
  } catch (error) {
    if (error instanceof FolderOnServerError || !(error instanceof FolderSettingsError))
      throw error;
    return { ...NO_FOLDER_SETTINGS, problem: error.message };
  }
}
