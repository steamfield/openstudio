/** Writes the editor's exports to the browser and reports the outcome. */

import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { fileName } from '@openstudio/core/export-options';
import type { StudioProject } from '@openstudio/core/project';
import { shippedData } from '@openstudio/core/shipped-data';
import { downloadBlob } from '../../shared/download';
import { selectPreviewSpec, selectSpec } from '../state/selectors';
import type { CommandDeps } from './commands';
import { exportImage } from './image-export';

/** Downloads precisely the rows and columns that leave with the chart. */
export function downloadData(project: StudioProject): void {
  const title = project.spec.chrome?.title;
  saveFile(
    exportCSV(shippedData(project).rows),
    fileName(typeof title === 'string' ? title : (title?.text ?? ''), 'csv'),
    'text/csv;charset=utf-8',
  );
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
    const state = deps.getState();
    const { format } = state.imageOptions;
    await exportImage(
      state.history.present,
      selectPreviewSpec(selectSpec(state), state.previewYear),
      state.imageOptions,
      state.previewWidth,
    );
    deps.dispatch({
      type: 'exportEnded',
      message: `Your ${format.toUpperCase()} export is ready.`,
    });
  } catch (error) {
    console.error('Export failed.', error);
    deps.dispatch({ type: 'exportFailed', message: 'The image could not be made. Try again.' });
  }
}
