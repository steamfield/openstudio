/** Handles the optional browser request to retain the library across storage pressure. */

let persistenceRequest: Promise<boolean> | undefined;

/** Requests persistent storage on the first save. */
export async function requestPersistence(storage?: StorageManager): Promise<boolean> {
  persistenceRequest ??= requestBrowserPersistence(storage);
  return persistenceRequest;
}

async function requestBrowserPersistence(storage?: StorageManager): Promise<boolean> {
  try {
    storage ??= globalThis.navigator?.storage;
    return (await storage?.persist?.()) ?? false;
  } catch (cause) {
    console.warn('This browser could not grant persistent storage.', cause);
    return false;
  }
}
