/**
 * Copies one chart from this browser's library into the signed-in member's library: its theme and
 * font files first, then the chart as a new chart through the import path. The browser original is
 * only read, never changed.
 */
import { ProjectFormatError } from '@openstudio/core/errors';
import { parseProject, type StudioProject } from '@openstudio/core/project';
import { ChartNotFoundError } from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import type { ThemeStore } from '@openstudio/library/theme-types';
import type { ChartMeta, ChartRecord, ChartStore } from '@openstudio/library/types';
import { createChart } from '../../charts/library-actions';

import { type ThemeTransfer, transferChartTheme } from '../../themes/transfer';

/** Where a chart is copied from or to: its chart store and the theme store beside it. */
export interface LibrarySide {
  charts: ChartStore;
  themes: ThemeStore;
}

/** A finished copy: the member's new chart, the browser revision it came from, and its theme. */
export interface MovedChart {
  copy: ChartMeta;
  sourceRevision: number;
  theme: ThemeTransfer;
}

/**
 * Reads a live, readable chart from the browser library.
 * @throws {ChartNotFoundError} When the chart is gone or in Trash.
 * @throws {ProjectFormatError} When the chart is damaged or saved by a newer OpenStudio.
 */
async function readBrowserChart(store: ChartStore, id: string) {
  const record = await store.get(id);
  if (!record || record.meta.deletedAt !== undefined) throw new ChartNotFoundError(id);
  return { record, project: readable(record) };
}

function readable({ meta, body }: ChartRecord): StudioProject {
  if (meta.status !== 'ok')
    throw new ProjectFormatError(meta.statusReason ?? 'This chart cannot be opened here.');
  return parseProject(body);
}

/**
 * Copies chart `id` from `from` to `to` as a new chart and announces it in `location`. The theme
 * goes first, so a copy never lands on the server without its fonts.
 * @throws {ChartNotFoundError} When the browser chart is gone or in Trash.
 * @throws {ProjectFormatError} When the browser chart cannot be read.
 * @throws {ThemeTransferRefusedError | ThemeAssetMissingError} When the theme cannot be copied.
 * @throws {StoreUnavailableError | StoreFullError | StaleWriteError} When either store fails.
 */
export async function moveChartToAccount(
  from: LibrarySide,
  to: LibrarySide,
  id: string,
  location: StoreLocation,
  now: number,
  destinations: Map<string, string>,
): Promise<MovedChart> {
  const { record, project } = await readBrowserChart(from.charts, id);
  const theme = await transferChartTheme(from.themes, to.themes, project);
  const key = `${id}:${record.meta.revision}`;
  const target = destinations.get(key) ?? crypto.randomUUID();
  destinations.set(key, target);
  const copy = await createChart(to.charts, project, now, location, undefined, target);
  destinations.delete(key);
  return { copy, sourceRevision: record.meta.revision, theme };
}
