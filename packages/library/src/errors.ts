import type { ChartMeta } from './types';

/**
 * The typed failures of a chart store. Each keeps the browser's original
 * error (usually a `DOMException`) as `cause`, so no store function returns a
 * default in place of a failure.
 */

/** The browser refused a write for lack of space. */
export class StoreFullError extends Error {
  override name = 'StoreFullError';
}

/** A put expected a revision the store no longer holds; `current` is what it holds now. */
export class StaleWriteError extends Error {
  override name = 'StaleWriteError';
  /** The stored metadata the write would have overwritten, or null when the chart does not exist. */
  readonly current: ChartMeta | null;

  /** A stale write against `current`. */
  constructor(message: string, current: ChartMeta | null, options?: ErrorOptions) {
    super(message, options);
    this.current = current;
  }
}

/** The store cannot be opened or used at all in this browser. */
export class StoreUnavailableError extends Error {
  override name = 'StoreUnavailableError';
}

/** The local connection stopped or was refused after refreshing its token. */
export class StoreStoppedError extends StoreUnavailableError {
  override name = 'StoreStoppedError';
}

/** An accounts-mode server answered 401: the session is missing or ended. Edits are kept. */
export class SignedOutError extends StoreStoppedError {
  override name = 'SignedOutError';
}

/** An accounts-mode server refused a signed-in member an action their role does not allow. */
export class ForbiddenError extends Error {
  override name = 'ForbiddenError';
}

export const FOLDER_CHANGED_MESSAGE = 'OpenStudio is now serving another folder. Reload the page.';

/** The server now serves another folder; this tab must keep its original chart. */
export class StoreFolderChangedError extends StoreUnavailableError {
  override name = 'StoreFolderChangedError';

  constructor() {
    super(FOLDER_CHANGED_MESSAGE);
  }
}

/** No chart has the id a delete or restore named. */
export class ChartNotFoundError extends Error {
  override name = 'ChartNotFoundError';
  /** The id that was not found. */
  readonly id: string;

  /** "There is no chart <id>." */
  constructor(id: string, options?: ErrorOptions) {
    super(`There is no chart ${id}.`, options);
    this.id = id;
  }
}
