/**
 * The theme service: built-ins plus stored themes, and the default for new charts. Phase 1 is the
 * read side and the default; save, duplicate, delete, import and `themeAssets` are phase 4.
 */

import { resolveTheme } from '@opendata-ai/openchart-core';
import { BUILT_IN_THEMES, builtInTheme } from '@openstudio/core/theme/built-in';
import { parseTheme } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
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
