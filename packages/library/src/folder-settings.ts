/**
 * A chart folder's own settings, `openstudio.json`: what new charts in it start with and where the
 * site draws them. The file is committed with the charts and shared by everyone who opens the
 * folder. This module reads its text; the server finds the file and resolves the theme it names.
 */

import { CHART_HEIGHT_RANGE } from '@openstudio/core/operations/layout';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { parseTheme } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';

/** The settings file's name, at the root of a chart folder. */
export const FOLDER_SETTINGS_FILE = 'openstudio.json';

/** The chart widths a folder may name, in pixels. The lower end is the phone check's width. */
export const FOLDER_WIDTH_RANGE = { min: 320, max: 2400 } as const;

/** Where a chart's id goes in the `place` line. */
export const PLACE_ID = '{id}';

/** A folder's settings. A setting the file leaves out is absent. */
export interface FolderSettings {
  /** The theme file new charts start in, as a path inside the folder. */
  theme?: string;
  /** The column width the site draws charts at, in pixels. */
  width?: number;
  /** The height a new chart takes when it stops being a table, in pixels. */
  height?: number;
  /** The line that puts a chart on a page of the site, with {@link PLACE_ID} for the chart's id. */
  place?: string;
}

/** What a folder's settings came to, with its theme read. `problem` says what was left out and why. */
export interface FolderSettingsState {
  settings: FolderSettings;
  theme: StudioTheme | null;
  problem: string | null;
}

/** A folder with no settings file, or one that could not be used. */
export const NO_FOLDER_SETTINGS: FolderSettingsState = { settings: {}, theme: null, problem: null };

/** The settings file cannot be used as written; the message names the setting. */
export class FolderSettingsError extends Error {
  override name = 'FolderSettingsError';
}

/** The folder's charts live on a server this build does not know how to reach. */
export class FolderOnServerError extends FolderSettingsError {
  override name = 'FolderOnServerError';
  constructor() {
    super("This folder's charts live on a server. Update OpenStudio.");
  }
}

function refuse(problem: string): never {
  throw new FolderSettingsError(`${FOLDER_SETTINGS_FILE}: ${problem}`);
}

function pixels(
  value: unknown,
  name: string,
  range: { readonly min: number; readonly max: number },
): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < range.min ||
    value > range.max
  )
    refuse(`"${name}" must be a whole number from ${range.min} to ${range.max}.`);
  return value;
}

/** Checks the setting's shape only. Whether it stays in the folder is for whoever opens the file. */
function themePath(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || !value.endsWith('.theme.json'))
    refuse('"theme" must be the path of a .theme.json file.');
  return value;
}

function placeLine(value: unknown): string {
  if (typeof value !== 'string' || !value.includes(PLACE_ID) || /[\r\n]/.test(value))
    refuse(`"place" must be one line that contains ${PLACE_ID}.`);
  return value;
}

/**
 * Reads the settings file's text. Keys this build doesn't know are ignored, so an older build can
 * open a newer folder, except `server`: ignoring that would start a second set of charts.
 * @throws {FolderOnServerError} When the folder names a server.
 * @throws {FolderSettingsError} When the text is not a JSON object, a setting is invalid or the
 * file's version is newer than this build reads.
 */
export function parseFolderSettings(text: string): FolderSettings {
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (cause) {
    throw new FolderSettingsError(`${FOLDER_SETTINGS_FILE} is not valid JSON.`, { cause });
  }
  if (!isPlainObject(value)) refuse('the file must hold a JSON object.');
  if (value.server !== undefined) throw new FolderOnServerError();
  if (value.version !== undefined && value.version !== 1) {
    if (typeof value.version === 'number' && value.version > 1)
      refuse('the file was written for a newer OpenStudio. Update to use its settings.');
    refuse('"version" must be 1.');
  }
  return {
    ...(value.theme === undefined ? {} : { theme: themePath(value.theme) }),
    ...(value.width === undefined
      ? {}
      : { width: pixels(value.width, 'width', FOLDER_WIDTH_RANGE) }),
    ...(value.height === undefined
      ? {}
      : { height: pixels(value.height, 'height', CHART_HEIGHT_RANGE) }),
    ...(value.place === undefined ? {} : { place: placeLine(value.place) }),
  };
}

/**
 * Reads the server's answer to `GET /_studio/v1/folder-settings`.
 * @throws {FolderSettingsError} When the answer is not a settings state.
 * @throws {ThemeFormatError} When the theme in it is not a valid theme.
 */
export function readFolderSettingsState(value: unknown): FolderSettingsState {
  if (
    !isPlainObject(value) ||
    !isPlainObject(value.settings) ||
    !(value.problem === null || typeof value.problem === 'string')
  )
    throw new FolderSettingsError('OpenStudio sent folder settings this page could not read.');
  return {
    settings: parseFolderSettings(JSON.stringify(value.settings)),
    theme: value.theme === null ? null : parseTheme(value.theme),
    problem: value.problem,
  };
}
