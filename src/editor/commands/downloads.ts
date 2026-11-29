/** Writes the editor's exports to the browser and reports the outcome. */

import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { messageOf } from '../../core/errors';
import { shippedData } from '../../core/shipped-data';
import { downloadBlob } from '../../shared/download';
import { selectExportFormat } from '../state/selectors';
import type { CommandDeps } from './commands';

const EXPORT_FAILED_MESSAGE = 'The export could not be made. Switch to preview and try again.';

/** An export ready to download, and the format it is in. */
interface ExportedFile {
  blob: Blob;
  format: string;
}

/**
 * A CSV of the project's shipped rows or an image of the current preview.
 * @throws {Error} When the preview is unavailable or its export fails.
 */
async function exportedFile(deps: CommandDeps): Promise<ExportedFile> {
  const state = deps.getState();
  const format = selectExportFormat(state);
  const exported =
    format === 'csv'
      ? exportCSV(shippedData(state.history.present).rows)
      : await deps.preview.current?.export(format);
  if (exported === undefined) throw new Error('Switch to preview before exporting.');
  if (typeof exported !== 'string') return { blob: exported, format };
  const type = format === 'svg' ? 'image/svg+xml' : 'text/csv;charset=utf-8';
  return { blob: new Blob([exported], { type }), format };
}

/** Downloads `contents` as a file called `name`, as JSON unless `type` says otherwise. */
export function saveFile(contents: string, name: string, type = 'application/json'): void {
  downloadBlob(new Blob([contents], { type }), name);
}

/**
 * Downloads the export in the current format. Never rejects: a failure ends the
 * export and its message shows in the notice row.
 */
export async function exportAs(deps: CommandDeps): Promise<void> {
  deps.dispatch({ type: 'exportStarted' });
  try {
    const { blob, format } = await exportedFile(deps);
    downloadBlob(blob, `openchart.${format}`);
    deps.dispatch({
      type: 'exportEnded',
      message: `Your ${format.toUpperCase()} export is ready.`,
    });
  } catch (error) {
    console.error('Export failed.', messageOf(error));
    deps.dispatch({ type: 'exportFailed', message: EXPORT_FAILED_MESSAGE });
  }
}
