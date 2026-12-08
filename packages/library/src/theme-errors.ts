/**
 * Defines the typed failures of a theme store. Storage-full and unavailable failures reuse
 * `StoreFullError` and `StoreUnavailableError` from `./errors`.
 */

import type { ThemeMeta } from './theme-types';

/** A put or delete expected a revision the store no longer holds; `current` is what it holds now. */
export class StaleThemeError extends Error {
  override name = 'StaleThemeError';
  /** The stored metadata the write would have overwritten, or null when the theme does not exist. */
  readonly current: ThemeMeta | null;

  /** A stale write against `current`. */
  constructor(message: string, current: ThemeMeta | null, options?: ErrorOptions) {
    super(message, options);
    this.current = current;
  }
}

/** No theme has the id a delete named. */
export class ThemeNotFoundError extends Error {
  override name = 'ThemeNotFoundError';
  /** The id that was not found. */
  readonly id: string;

  /** Creates a theme-not-found refusal for the requested id. */
  constructor(id: string, options?: ErrorOptions) {
    super(`There is no theme ${id}.`, options);
    this.id = id;
  }
}

/** The write names a built-in theme, or (RFC 15) this user may not change themes. */
export class ThemeNotAllowedError extends Error {
  override name = 'ThemeNotAllowedError';

  /** Defaults to the built-in refusal. */
  constructor(
    message = 'Built-in themes cannot be changed. Duplicate this one to edit it.',
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** A theme references font uploads that are no longer stored. */
export class ThemeAssetMissingError extends Error {
  override name = 'ThemeAssetMissingError';
  /** The missing font asset ids in body order. */
  readonly assetIds: string[];

  /** Creates the missing-font refusal for the referenced assets. */
  constructor(assetIds: string[], options?: ErrorOptions) {
    super('This theme uses a font file that is no longer stored. Upload the font again.', options);
    this.assetIds = assetIds;
  }
}
