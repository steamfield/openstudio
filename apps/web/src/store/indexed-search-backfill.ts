/** Fills the metadata index of browser charts saved before search. */
import { storedSearch } from '@openstudio/library/search-fields';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import type { RunLibraryTransaction as Run } from './indexed-projects';

/** Whether a readable row predates search fields and its body should be read to fill them. */
function needsSearch(meta: ChartMeta): boolean {
  return meta.status === 'ok' && meta.search === undefined;
}

/** Reads one older row and fills its search fields unless it changed since it was read. */
async function fillSearch(run: Run, id: string, signal: AbortSignal): Promise<void> {
  const read = await run(['meta', 'bodies'], 'readonly', async (tx) => {
    const meta: ChartMeta | undefined = await tx.objectStore('meta').get(id);
    const entry: { body: string } | undefined = await tx.objectStore('bodies').get(id);
    return meta && entry && needsSearch(meta)
      ? { revision: meta.revision, body: entry.body }
      : null;
  });
  if (!read) return;
  const search = storedSearch(read.body, (error) =>
    console.warn('Could not read a chart body to index it for search.', {
      id,
      errorClass: error.constructor.name,
    }),
  );
  signal.throwIfAborted();
  await run(['meta'], 'readwrite', async (tx) => {
    const metas = tx.objectStore('meta');
    const meta: ChartMeta | undefined = await metas.get(id);
    if (!meta || meta.revision !== read.revision || !needsSearch(meta)) return;
    await metas.put({ ...meta, search });
  });
}

/** Stops between records on abort or a transaction failure. */
export function searchBackfill(run: Run): NonNullable<ChartStore['backfillSearch']> {
  return async (progress, signal) => {
    signal.throwIfAborted();
    const older = await run(['meta'], 'readonly', async (tx) => {
      const metas: ChartMeta[] = await tx.objectStore('meta').getAll();
      return metas.filter(needsSearch).map(({ id }) => id);
    });
    if (older.length) progress(0, older.length);
    for (const [index, id] of older.entries()) {
      signal.throwIfAborted();
      await fillSearch(run, id, signal);
      progress(index + 1, older.length);
    }
  };
}
