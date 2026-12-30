/** Keeps the public-data default on this device, separately for each library and member. */
import type { StoreLocation } from '@openstudio/library/location';

/** A new confirmation replaces the previous one, even for the same endpoint. */
export interface RowDefault {
  destination?: string;
  id?: string;
  temporary: boolean;
}

/** The stable library and member, independent of the current sign-in token. */
export function rowOwner(location: StoreLocation, memberId?: string) {
  if (location.kind === 'server') {
    if (!memberId) return;
    return JSON.stringify(['server', location.host, memberId]);
  }
  return JSON.stringify(location.kind === 'folder' ? ['folder', location.path] : ['browser']);
}

const page = new Map<string, RowDefault>();

function readStored(raw: string | null): RowDefault {
  if (raw === null) return { temporary: false };
  try {
    const entry: unknown = JSON.parse(raw);
    if (
      Array.isArray(entry) &&
      entry.length === 2 &&
      entry.every((v) => typeof v === 'string' && v.trim())
    )
      return { id: entry[0], destination: entry[1], temporary: false };
  } catch (cause) {
    if (!(cause instanceof SyntaxError)) throw cause;
  }
  return { temporary: false };
}

/** Reads the latest confirmation on every acceptance, including changes from another tab. */
export function rowDefaults(owner: string) {
  const key = `openstudio:public-rows:v1:${owner}`;
  function read(): RowDefault {
    const fallback = page.get(key);
    if (fallback) return fallback;
    try {
      return readStored(localStorage.getItem(key));
    } catch {
      return { temporary: true };
    }
  }

  function write(destination?: string) {
    const id = crypto.randomUUID();
    try {
      if (destination) localStorage.setItem(key, JSON.stringify([id, destination]));
      else localStorage.removeItem(key);
      page.delete(key);
    } catch {
      page.set(key, { id, destination, temporary: true });
    }
  }

  function subscribe(refresh: () => void) {
    function changed(event: StorageEvent) {
      if (event.key === key || event.key === null) {
        page.delete(key);
        refresh();
      }
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }

  return { read, write, subscribe };
}

/** Only a search that created a chart can bring a confirmation into its first editor session. */
export function openingDefault(owner: string) {
  const preferences = rowDefaults(owner);
  let pending: { chart: string; id?: string } | undefined;
  return {
    ...preferences,
    owner,
    created(chart: string) {
      pending = { chart, id: preferences.read().id };
    },
    take(chart: string) {
      const opening = pending;
      pending = undefined;
      return opening?.chart === chart ? opening.id : undefined;
    },
  };
}
