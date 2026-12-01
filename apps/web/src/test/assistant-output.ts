/** Observes credential-bearing browser boundaries and readable persisted values. */
import { wrap } from 'idb';
import { vi } from 'vitest';

/** Captures all console methods without hiding their output. */
export function captureConsole() {
  return (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
    vi.spyOn(console, method),
  );
}

/** Serializes Error details, including nested causes, without losing them to empty objects. */
export function diagnosticText(value: unknown): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(value, (_key, current) => {
    if (current && typeof current === 'object') {
      if (seen.has(current)) return '[Circular]';
      seen.add(current);
    }
    return current instanceof Error
      ? {
          ...current,
          name: current.name,
          message: current.message,
          stack: current.stack,
          cause: current.cause,
        }
      : current;
  });
}

async function readable(value: unknown): Promise<unknown> {
  if (value instanceof Document) return new XMLSerializer().serializeToString(value);
  if (value instanceof Blob) return value.text();
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value))
    return new TextDecoder().decode(value);
  if (value instanceof URLSearchParams) return value.toString();
  if (value instanceof FormData) return readable(Object.fromEntries(value));
  if (Array.isArray(value)) return Promise.all(value.map(readable));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    await Promise.all(
      Object.entries(value).map(async ([key, item]) => [key, await readable(item)]),
    ),
  );
}

/** Reads keys and records from every store in every existing IndexedDB database. */
export async function allStoredText(): Promise<string> {
  const databases = await indexedDB.databases();
  const contents = await Promise.all(
    databases.map(async ({ name }) => {
      if (!name) throw new Error('An IndexedDB database has no name.');
      const db = await wrap(indexedDB.open(name));
      if (!db) throw new Error(`Could not open ${name}.`);
      try {
        const stores = await Promise.all(
          Array.from(db.objectStoreNames).map(async (store) => ({
            store,
            keys: await db.getAllKeys(store),
            values: await db.getAll(store),
          })),
        );
        return { name, stores: await readable(stores) };
      } finally {
        db.close();
      }
    }),
  );
  return diagnosticText({
    databases: contents,
    local: { ...localStorage },
    session: { ...sessionStorage },
  });
}

/** Captures beacon and XHR destinations and bodies before they leave the browser. */
export function captureOtherRequests() {
  const sent: { url: string; body: unknown; headers?: string[] }[] = [];
  vi.spyOn(navigator, 'sendBeacon').mockImplementation((url, body) => {
    sent.push({ url: String(url), body });
    return true;
  });
  const opened = new WeakMap<XMLHttpRequest, { url: string; headers: string[] }>();
  vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation(function (
    this: XMLHttpRequest,
    _method,
    url,
  ) {
    opened.set(this, { url: String(url), headers: [] });
  });
  vi.spyOn(XMLHttpRequest.prototype, 'setRequestHeader').mockImplementation(function (
    this: XMLHttpRequest,
    name,
    value,
  ) {
    const request = opened.get(this);
    if (!request) throw new Error('An observed XHR header was set without opening it.');
    request.headers.push(`${name}: ${value}`);
  });
  vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(function (
    this: XMLHttpRequest,
    body,
  ) {
    const request = opened.get(this);
    if (!request) throw new Error('An observed XHR was sent without opening it.');
    sent.push({ ...request, body });
  });
  return async () =>
    Promise.all(
      sent.map(async ({ url, body, headers }) => ({
        url,
        contents: `${url} ${diagnosticText(headers)} ${diagnosticText(await readable(body))}`,
      })),
    );
}
