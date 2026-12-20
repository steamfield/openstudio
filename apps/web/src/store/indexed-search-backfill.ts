/** Updates older search fields and previews without editing the chart. */
import { storedSearch } from '@openstudio/library/search-fields';
import { needsThumbnail, refreshedThumbnail } from '@openstudio/library/thumbnail';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import type { RunLibraryTransaction as Run } from './indexed-projects';

function needsUpdate(meta: ChartMeta): boolean {
  return (meta.status === 'ok' && meta.search === undefined) || needsThumbnail(meta);
}

/** Reads one older row and updates its metadata unless it changed since it was read. */
async function fillMetadata(run: Run, id: string, signal: AbortSignal): Promise<void> {
  const read = await run(['meta', 'bodies'], 'readonly', async (tx) => {
    const meta: ChartMeta | undefined = await tx.objectStore('meta').get(id);
    const entry: { body: string } | undefined = await tx.objectStore('bodies').get(id);
    return meta && entry && needsUpdate(meta) ? { meta, body: entry.body } : null;
  });
  if (!read) return;
  const search =
    read.meta.search ??
    storedSearch(read.body, (error) =>
      console.warn('Could not read a chart body to index it for search.', {
        id,
        errorClass: error.constructor.name,
      }),
    );
  const thumbnail = needsThumbnail(read.meta)
    ? refreshedThumbnail(read.meta, read.body)
    : undefined;
  signal.throwIfAborted();
  await run(['meta'], 'readwrite', async (tx) => {
    const metas = tx.objectStore('meta');
    const meta: ChartMeta | undefined = await metas.get(id);
    if (!meta || meta.revision !== read.meta.revision || !needsUpdate(meta)) return;
    if (thumbnail !== undefined && needsThumbnail(meta)) meta.thumbnail = thumbnail;
    await metas.put({ ...meta, search });
  });
}

/** Stops between records on abort or a transaction failure. */
export function searchBackfill(run: Run): NonNullable<ChartStore['backfillSearch']> {
  return async (progress, signal) => {
    signal.throwIfAborted();
    const older = await run(['meta'], 'readonly', async (tx) => {
      const metas: ChartMeta[] = await tx.objectStore('meta').getAll();
      return metas.filter(needsUpdate).map(({ id }) => id);
    });
    if (older.length) progress(0, older.length);
    for (const [index, id] of older.entries()) {
      signal.throwIfAborted();
      await fillMetadata(run, id, signal);
      progress(index + 1, older.length);
    }
  };
}
