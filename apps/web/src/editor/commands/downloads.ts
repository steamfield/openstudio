/** Writes the editor's exports to the browser and reports the outcome. */

import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { imageFileName } from '@openstudio/core/export-options';
import { shippedData } from '@openstudio/core/shipped-data';
import { downloadBlob } from '../../shared/download';
import {
  effectiveImageOptions,
  selectIsTable,
  selectPreviewSpec,
  selectSpec,
} from '../state/selectors';
import type { CommandDeps } from './commands';
import { exportImage as downloadImage } from './image-export';

/** Downloads the shipped rows as CSV; the notice reports a browser refusal once. */
export function downloadData(deps: CommandDeps): void {
  try {
    const project = deps.getState().history.present;
    saveFile(
      exportCSV(shippedData(project).rows),
      imageFileName(project, 'csv'),
      'text/csv;charset=utf-8',
    );
    deps.dispatch({ type: 'exportEnded', message: 'Your CSV export is ready.' });
  } catch (error) {
    console.error('Data download failed.', error);
    deps.dispatch({
      type: 'exportFailed',
      message: 'The data could not be downloaded. Try again.',
    });
  }
}

/** Downloads `contents` as a file called `name`, as JSON unless `type` says otherwise. */
export function saveFile(contents: string, name: string, type = 'application/json'): void {
  downloadBlob(new Blob([contents], { type }), name);
}

/**
 * Downloads a sized image of the preview. Never rejects: failures show in the notice row.
 */
export async function exportImage(deps: CommandDeps): Promise<void> {
  deps.dispatch({ type: 'exportStarted' });
  try {
    const state = deps.getState();
    const options = effectiveImageOptions(state.imageOptions, selectIsTable(selectSpec(state)));
    const { format } = options;
    await downloadImage(
      state.history.present,
      selectPreviewSpec(selectSpec(state), state.previewYear),
      options,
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
