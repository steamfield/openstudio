/**
 * The theme service: built-ins plus stored themes, and the default for new charts. Phase 1 is the
 * read side and the default; save, duplicate, delete, import and `themeAssets` are phase 4.
 */

import { resolveTheme } from '@opendata-ai/openchart-core';
import type { StudioProject } from '@openstudio/core/project';
import { BUILT_IN_THEMES, builtInTheme } from '@openstudio/core/theme/built-in';
import { parseTheme } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { ChartMeta } from '@openstudio/library/types';
import type { ThemeMeta, ThemeStore } from '../store/theme-types';

/** The themes this browser can offer. */
export interface ThemeListing {
  themes: ListedTheme[];
  /** The store's list failed; built-ins are still listed. */
  failed: boolean;
}

/** One row of the theme list. */
export interface ListedTheme {
  id: string;
  name: string;
  builtIn: boolean;
  /** False for damaged and newer stored themes. */
  selectable: boolean;
  /** Why a stored row cannot be selected; null for a readable theme. */
  unreadable: 'damaged' | 'newer' | null;
  /** The first three categorical colors, light values. */
  swatches: string[];
  /** The parsed theme, or null when it is not selectable. */
  theme: StudioTheme | null;
}

/** Built-ins first in `BUILT_IN_IDS` order, then stored themes by name. Never rejects. */
export async function listThemes(store: ThemeStore): Promise<ThemeListing> {
  const builtIns = BUILT_IN_THEMES.map((theme) => listed(theme, true));
  try {
    const records = (await store.list()).sort((a, b) => a.meta.name.localeCompare(b.meta.name));
    const stored = records.map(({ meta, body }): ListedTheme => {
      if (meta.status === 'ok') {
        try {
          return listed(parseTheme(JSON.parse(body)), false);
        } catch (cause) {
          warnUnreadable(meta.id, 'damaged', cause);
        }
      } else warnUnreadable(meta.id, meta.status);
      return {
        id: meta.id,
        name: meta.name,
        builtIn: false,
        selectable: false,
        unreadable: meta.status === 'newer' ? 'newer' : 'damaged',
        swatches: [],
        theme: null,
      };
    });
    return { themes: [...builtIns, ...stored], failed: false };
  } catch (cause) {
    console.error('This browser could not load themes.', cause);
    return { themes: builtIns, failed: true };
  }
}

/** The default for new charts. Never rejects: null when unset, missing, damaged, newer or unreadable. */
export async function defaultTheme(store: ThemeStore): Promise<StudioTheme | null> {
  try {
    const id = await store.getDefaultId();
    if (id === null) return null;
    const builtIn = builtInTheme(id);
    if (builtIn) return builtIn;
    const record = await store.get(id);
    if (record?.meta.status === 'ok') {
      try {
        return parseTheme(JSON.parse(record.body));
      } catch (cause) {
        warnDefault(id, cause);
        return null;
      }
    }
    warnDefault(id);
  } catch (cause) {
    if (!reportedDefaultError) {
      reportedDefaultError = true;
      console.error('This browser could not load its default theme.', cause);
    }
  }
  return null;
}

/** Sets or clears the default. @throws StoreFullError, ThemeNotAllowedError, StoreUnavailableError */
export function setDefaultTheme(store: ThemeStore, id: string | null): Promise<void> {
  return store.setDefaultId(id);
}

const warned = new Set<string>();
let reportedDefaultError = false;

function warnOnce(key: string, message: string, cause?: unknown) {
  if (warned.has(key)) return;
  warned.add(key);
  if (cause === undefined) console.warn(message);
  else console.warn(message, cause);
}

function warnUnreadable(id: string, status: Exclude<ThemeMeta['status'], 'ok'>, cause?: unknown) {
  const message =
    status === 'newer'
      ? `The theme “${id}” was saved by a newer version of OpenStudio.`
      : `The theme “${id}” is damaged.`;
  warnOnce(id, message, cause);
}

function warnDefault(id: string, cause?: unknown) {
  warnOnce(
    `default:${id}`,
    `The default theme “${id}” is missing or cannot be read. Using no default theme.`,
    cause,
  );
}

function listed(theme: StudioTheme, builtIn: boolean): ListedTheme {
  return {
    id: theme.id,
    name: theme.name,
    builtIn,
    selectable: true,
    unreadable: null,
    swatches: resolveTheme(theme.config).colors.categorical.slice(0, 3),
    theme,
  };
}

export type OpenedTheme =
  | { kind: 'built-in'; theme: StudioTheme }
  | { kind: 'stored'; theme: StudioTheme; meta: ThemeMeta }
  | { kind: 'unreadable'; meta: ThemeMeta }
  | { kind: 'missing' };
/** @throws StoreUnavailableError */
export async function openTheme(_store: ThemeStore, _id: string): Promise<OpenedTheme> {
  throw new Error('Not implemented: openTheme');
}
/** Slug of name in [a-z0-9-] (max 40), never a built-in or taken id; "-2", "-3"… on collision; "theme" when empty. */
export function themeIdFor(_name: string, _taken: ReadonlySet<string>): string {
  throw new Error('Not implemented: themeIdFor');
}
/** Puts the theme with every fonts[].data removed and updatedAt = now, then announces themeChanged.
 * @throws StaleThemeError, StoreFullError, StoreUnavailableError, ThemeNotAllowedError, ThemeFormatError, ThemeAssetMissingError */
export async function saveTheme(
  _store: ThemeStore,
  _theme: StudioTheme,
  _expectedRevision: number | null,
): Promise<ThemeMeta> {
  throw new Error('Not implemented: saveTheme');
}
/** Saves source under themeIdFor(name) with name `Copy of <source.name>` unless given; same assetIds. @throws as saveTheme */
export async function duplicateTheme(
  _store: ThemeStore,
  _source: StudioTheme,
  _name?: string,
): Promise<{ theme: StudioTheme; meta: ThemeMeta }> {
  throw new Error('Not implemented: duplicateTheme');
}
/** Deletes and announces. @throws ThemeNotFoundError, StaleThemeError, ThemeNotAllowedError, StoreFullError, StoreUnavailableError */
export async function deleteTheme(
  _store: ThemeStore,
  _id: string,
  _expectedRevision: number,
): Promise<void> {
  throw new Error('Not implemented: deleteTheme');
}
/** checkWoff2, then putAsset. @throws FontFileError, StoreFullError, StoreUnavailableError */
export async function uploadFont(_store: ThemeStore, _file: Blob): Promise<string> {
  throw new Error('Not implemented: uploadFont');
}
/** UTF-8 JSON, parseTheme, every font has data passing decodeFontData; assetId rewritten to sha256(data). @throws ThemeFormatError */
export async function readThemeFile(_bytes: Uint8Array): Promise<StudioTheme> {
  throw new Error('Not implemented: readThemeFile');
}
export type ThemeImportPlan =
  | { kind: 'add'; theme: StudioTheme }
  | { kind: 'same'; theme: StudioTheme }
  | { kind: 'collision'; theme: StudioTheme; existing: ThemeMeta | null; canReplace: boolean };
/** @throws StoreUnavailableError */
export async function planThemeImport(
  _store: ThemeStore,
  _theme: StudioTheme,
): Promise<ThemeImportPlan> {
  throw new Error('Not implemented: planThemeImport');
}
/** putAsset for each font, then saveTheme. 'copy' uses duplicate naming. @throws as saveTheme */
export async function importTheme(
  _store: ThemeStore,
  _plan: Exclude<ThemeImportPlan, { kind: 'same' }>,
  _choice: 'add' | 'replace' | 'copy',
): Promise<{ theme: StudioTheme; meta: ThemeMeta }> {
  throw new Error('Not implemented: importTheme');
}
/** `<id>.theme.json` with every font's data filled. @throws ThemeAssetMissingError, StoreUnavailableError */
export async function exportThemeFile(
  _store: ThemeStore,
  _theme: StudioTheme,
): Promise<{ name: string; bytes: Uint8Array }> {
  throw new Error('Not implemented: exportThemeFile');
}
export interface ThemeAssetFont {
  family: string;
  weight: string;
  style: 'normal' | 'italic';
  bytes: Uint8Array;
}
export interface ThemeAssets {
  fonts: ThemeAssetFont[];
  missingFamilies: string[];
}
/** Finding 18: for each themeFamilies(spec.theme) not in BUNDLED_CHART_FAMILIES, every face of that family from one stored ok theme
 * (the ref'd theme first, then the latest updatedAt). Unresolved families go to missingFamilies. Never rejects: on a store failure, one console.error and no fonts. */
export async function themeAssets(
  _store: ThemeStore,
  _project: StudioProject,
): Promise<ThemeAssets> {
  throw new Error('Not implemented: themeAssets');
}
/** Live ok charts per themeId. */
export function chartsByTheme(
  _charts: readonly Pick<ChartMeta, 'themeId' | 'deletedAt' | 'status'>[],
): ReadonlyMap<string, number> {
  throw new Error('Not implemented: chartsByTheme');
}
