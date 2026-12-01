/**
 * The theme service: built-ins plus stored themes, and the default for new charts. Phase 1 is the
 * read side and the default; save, duplicate, delete, import and `themeAssets` are phase 4.
 */

import { resolveTheme } from '@opendata-ai/openchart-core';
import { BUILT_IN_THEMES, builtInTheme } from '@openstudio/core/theme/built-in';
import { parseTheme } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { ThemeStore } from '../store/theme-types';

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
  /** The first three categorical colors, light values. */
  swatches: string[];
  /** The parsed theme, or null when it is not selectable. */
  theme: StudioTheme | null;
}

/** Built-ins first in `BUILT_IN_IDS` order, then stored themes by name. Never rejects. */
export async function listThemes(store: ThemeStore): Promise<ThemeListing> {
  const builtIns = BUILT_IN_THEMES.map((theme) => listed(theme, true));
  try {
    const metas = (await store.list()).sort((a, b) => a.name.localeCompare(b.name));
    const stored = await Promise.all(
      metas.map(async (meta): Promise<ListedTheme> => {
        if (meta.status === 'ok') {
          const record = await store.get(meta.id);
          if (record) {
            try {
              return listed(parseTheme(JSON.parse(record.body)), false);
            } catch (cause) {
              warnUnreadable(meta.id, cause);
            }
          }
        } else warnUnreadable(meta.id);
        return {
          id: meta.id,
          name: meta.name,
          builtIn: false,
          selectable: false,
          swatches: [],
          theme: null,
        };
      }),
    );
    return { themes: [...builtIns, ...stored], failed: false };
  } catch (cause) {
    console.error('This browser could not load themes.', cause);
    return { themes: builtIns, failed: true };
  }
}

/** The default for new charts. Never rejects: Clarity when unset, missing, damaged, newer or unreadable. */
export async function defaultTheme(store: ThemeStore): Promise<StudioTheme> {
  const clarity = BUILT_IN_THEMES[0];
  try {
    const id = await store.getDefaultId();
    if (id === null) return clarity;
    const builtIn = builtInTheme(id);
    if (builtIn) return builtIn;
    const record = await store.get(id);
    if (record?.meta.status === 'ok') {
      try {
        return parseTheme(JSON.parse(record.body));
      } catch (cause) {
        warnUnreadable(id, cause);
        return clarity;
      }
    }
    if (!warned.has(id)) {
      warned.add(id);
      console.warn(`The default theme “${id}” is missing or cannot be read. Using Clarity.`);
    }
  } catch (cause) {
    console.error('This browser could not load its default theme.', cause);
  }
  return clarity;
}

/** Sets or clears the default. @throws StoreFullError, ThemeNotAllowedError, StoreUnavailableError */
export function setDefaultTheme(store: ThemeStore, id: string | null): Promise<void> {
  return store.setDefaultId(id);
}

const warned = new Set<string>();

function warnUnreadable(id: string, cause?: unknown) {
  if (warned.has(id)) return;
  warned.add(id);
  console.warn(`The theme “${id}” cannot be read in this OpenStudio.`, cause);
}

function listed(theme: StudioTheme, builtIn: boolean): ListedTheme {
  return {
    id: theme.id,
    name: theme.name,
    builtIn,
    selectable: true,
    swatches: resolveTheme(theme.config).colors.categorical.slice(0, 3),
    theme,
  };
}
