import { exportCSV } from '@opendata-ai/openchart-vanilla';
import type { CommandDeps } from './commands';
import { messageOf } from './errors';
import { selectExportFormat, selectSpec } from './selectors';

/**
 * Writing files to the user: plain downloads and the Publish step's export,
 * which reports its outcome in the notice row.
 */

/** How long a download's object URL lives before it is revoked. */
const OBJECT_URL_LIFETIME_MS = 1000;

/** An export ready to download, and the format it is in. */
interface ExportedFile {
  blob: Blob;
  format: string;
}

/** Starts a browser download of `blob` as `name`. */
function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
}

/**
 * The export as a file: CSV of the document's full rows, never the filtered
 * preview, or an image the preview renders.
 * @throws When the preview is not mounted, or when the preview's export fails.
 */
async function exportedFile(deps: CommandDeps): Promise<ExportedFile> {
  const state = deps.getState();
  const format = selectExportFormat(state);
  const exported =
    format === 'csv'
      ? exportCSV(selectSpec(state).data)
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
    console.error(error);
    deps.dispatch({ type: 'exportEnded', message: messageOf(error) });
  }
}
