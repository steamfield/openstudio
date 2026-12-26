/**
 * Defines the theme store contract (RFC 10 "Modules and boundaries"). Themes live apart from charts,
 * because the two change for different reasons. Browser and server adapters share the
 * same storage rules.
 */

/** A stored theme's metadata, readable without parsing its body. */
export interface ThemeMeta {
  id: string;
  name: string;
  /** 1 on first put, +1 on each put. For write concurrency only, never for "updated". */
  revision: number;
  updatedAt: number;
  /** 'newer': a body with a theme format version above 1. */
  status: 'ok' | 'damaged' | 'newer';
  /** Font files the body references. */
  assetIds: string[];
  /** Always true in the browser; RFC 15 sets it per user. */
  editable: boolean;
  /** Present for the theme a chart folder's own settings name, which nobody edits in the app. */
  source?: 'folder';
}

/** A theme as stored: metadata and the serialized `StudioTheme` text. */
export interface ThemeRecord {
  meta: ThemeMeta;
  body: string;
}

/** Where themes live. Built-in ids are reserved: `put` refuses them. */
export interface ThemeStore {
  /** The storage adapter holding these themes. */
  readonly kind: 'indexeddb' | 'memory' | 'file' | 'http';
  /** @throws StoreUnavailableError */
  list(): Promise<ThemeRecord[]>;
  /** @throws StoreUnavailableError */
  get(id: string): Promise<ThemeRecord | null>;
  /** Collects assets no theme references after the write. @throws StaleThemeError, StoreFullError, StoreUnavailableError, ThemeNotAllowedError, ThemeFormatError, ThemeAssetMissingError */
  put(record: ThemeRecord, options?: { expectedRevision?: number | null }): Promise<ThemeMeta>;
  /** @throws ThemeNotFoundError, StaleThemeError, ThemeNotAllowedError, StoreFullError, StoreUnavailableError */
  delete(id: string, options?: { expectedRevision?: number }): Promise<void>;
  /** The default for new charts as this user sees it: in the browser, this browser's; on a server, the workspace's. @throws StoreUnavailableError */
  getDefaultId(): Promise<string | null>;
  /** @throws StoreFullError, ThemeNotAllowedError, StoreUnavailableError */
  setDefaultId(id: string | null): Promise<void>;
  /** WOFF2 files by content hash (hex SHA-256 of the bytes). @throws StoreFullError, StoreUnavailableError */
  putAsset(file: Blob): Promise<string>;
  /** @throws StoreUnavailableError */
  getAsset(id: string): Promise<Blob | null>;
}
