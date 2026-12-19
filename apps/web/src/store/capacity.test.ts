import 'fake-indexeddb/auto';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, it, onTestFinished, vi } from 'vitest';
import { indexedStore } from '../test/indexed-store';
import { LIBRARY_DB, LIBRARY_VERSION, openStore } from './open-store';

// The time `list()` takes is reported by `bun run report:timings`, not asserted: it depends on the host.
it('lists only metadata for 200 one-megabyte charts', async () => {
  const store = await indexedStore();
  const body = 'x'.repeat(1_000_000);
  const ids = Array.from({ length: 200 }, (_, index) => `chart-${index}`);
  for (const id of ids) await store.put(chartFixture(id, {}, body));
  const durations = [];
  for (let run = 0; run < 5; run++) {
    const start = performance.now();
    const charts = await store.list();
    durations.push(performance.now() - start);
    expect(charts.map(({ id }) => id).sort()).toEqual([...ids].sort());
    expect(charts.every((meta) => meta.bytes === 1_000_000 && !('body' in meta))).toBe(true);
  }
  const medianListMs = durations.sort((a, b) => a - b)[2];
  console.log(`TIMING store-list-200-charts ${JSON.stringify({ medianListMs })}`);
}, 15_000);

it('reads no input bodies when listing in memory', async () => {
  const store = createMemoryStore();
  const body = 'x'.repeat(1_000_000);
  const records = Array.from({ length: 200 }, (_, index) =>
    chartFixture(`chart-${index}`, {}, body),
  );
  let reads = 0;
  for (const { meta } of records) {
    await store.put({
      meta,
      get body() {
        reads++;
        return body;
      },
    });
  }
  expect(reads).toBeGreaterThan(0);
  reads = 0;
  const listed = await store.list();
  expect(listed.map(({ id }) => id)).toEqual(records.map(({ meta }) => meta.id));
  expect(reads).toBe(0);
});

it('falls back to memory with a reason when IndexedDB is missing', async () => {
  vi.stubGlobal('indexedDB', undefined);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const { store, unavailableReason } = await openStore();
  expect(store.kind).toBe('memory');
  expect(unavailableReason).toBe(
    'This browser is not keeping charts. Download projects to save your work.',
  );
});

it('falls back to memory without throwing when IndexedDB cannot open', async () => {
  const factory = new IDBFactory();
  const open = vi.spyOn(factory, 'open').mockImplementation(() => {
    throw new DOMException('Permission denied', 'SecurityError');
  });
  onTestFinished(() => open.mockRestore());
  const { store, unavailableReason } = await openStore(factory);
  expect(store.kind).toBe('memory');
  expect(unavailableReason).toBe(
    'This browser is not keeping charts. Download projects to save your work.',
  );
});

it('explains that the browser library requires a newer install', async () => {
  const factory = new IDBFactory();
  const request = factory.open(LIBRARY_DB, LIBRARY_VERSION + 1);
  await new Promise<void>((resolve, reject) => {
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
    request.onerror = () => reject(request.error);
  });
  const { store, unavailableReason } = await openStore(factory);
  expect(store.kind).toBe('memory');
  expect(unavailableReason).toBe(
    'This library was upgraded by a newer OpenStudio. Update this install to open it.',
  );
});
