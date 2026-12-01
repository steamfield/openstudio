/**
 * The theme service: built-ins plus stored themes, and the default for new charts. Phase 1 is the
 * read side and the default; save, duplicate, delete, import and `themeAssets` are phase 4.
 */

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
export function listThemes(_store: ThemeStore): Promise<ThemeListing> {
  throw new Error('not implemented: lane 1/b');
}

/** The default for new charts. Never rejects: Clarity when unset, missing, damaged, newer or unreadable. */
export function defaultTheme(_store: ThemeStore): Promise<StudioTheme> {
  throw new Error('not implemented: lane 1/b');
}

/** Sets or clears the default. @throws StoreFullError, ThemeNotAllowedError, StoreUnavailableError */
export function setDefaultTheme(_store: ThemeStore, _id: string | null): Promise<void> {
  throw new Error('not implemented: lane 1/b');
}
