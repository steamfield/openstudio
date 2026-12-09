/** Writes the editor's exports to the browser and reports the outcome. */

import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { EmbedRefusedError, embedDocument } from '@openstudio/core/embed-document';
import { ProjectFormatError } from '@openstudio/core/errors';
import { IMAGE_FORMAT_LABELS, imageFileName } from '@openstudio/core/export-options';
import { shippedData } from '@openstudio/core/shipped-data';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { downloadBlob } from '../../shared/download';
import {
  effectiveImageOptions,
  selectIsTable,
  selectPreviewSpec,
  selectSpec,
} from '../state/selectors';
import type { CommandDeps } from './commands';
import { downloadEmbed } from './embed-download';
import { downloadImageFile, ImageTooLargeError } from './image-export';
import { openTestEmbed, TestEmbedBlockedError } from './test-embed';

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
  const state = deps.getState();
  const options = effectiveImageOptions(state.imageOptions, selectIsTable(selectSpec(state)));
  await reportExport(
    deps,
    () =>
      downloadImageFile(
        state.history.present,
        selectPreviewSpec(selectSpec(state), state.previewYear),
        options,
        state.previewWidth,
        deps.chartExports.signal,
        exportThemes(deps),
      ),
    `Your ${IMAGE_FORMAT_LABELS[options.format]} export is ready.`,
    'image',
  );
}

/** Runs one export at a time and silently stops work cancelled by leaving the chart. */
async function reportExport(
  deps: CommandDeps,
  work: () => Promise<void>,
  message: string,
  kind: 'image' | 'embed',
): Promise<string | undefined> {
  if (deps.getState().exporting) return;
  const signal = deps.chartExports.signal;
  deps.dispatch({ type: 'exportStarted' });
  try {
    signal.throwIfAborted();
    await work();
    signal.throwIfAborted();
    deps.dispatch({ type: 'exportEnded', message });
  } catch (error) {
    if (signal.aborted) {
      deps.dispatch({ type: 'exportStopped' });
      return;
    }
    if (
      error instanceof EmbedRefusedError ||
      error instanceof TestEmbedBlockedError ||
      (kind === 'embed' && error instanceof ProjectFormatError)
    ) {
      deps.dispatch({ type: 'exportStopped' });
      return error.message;
    }
    // A refusal's sentence is shown as it is; anything else is a bug, logged once.
    const refused = error instanceof ImageTooLargeError || error instanceof ProjectFormatError;
    if (!refused)
      console.error(kind === 'embed' ? 'Embed export failed.' : 'Export failed.', error);
    deps.dispatch({
      type: 'exportFailed',
      message: refused
        ? error.message
        : kind === 'embed'
          ? 'The embed could not be made. Reload the page and try again.'
          : 'The image could not be made. Try again.',
    });
  }
}

/** Downloads the published chart folder through the shared export lifecycle. */
export function downloadCurrentEmbed(deps: CommandDeps): Promise<string | undefined> {
  const { history, width } = deps.getState();
  return reportExport(
    deps,
    () => {
      const chart = embedDocument(history.present, { runtime: '', width });
      return downloadEmbed(
        history.present,
        width,
        deps.chartExports.signal,
        chart,
        exportThemes(deps),
      );
    },
    'Your embed is ready.',
    'embed',
  );
}

/** Opens the published chart locally through the shared export lifecycle. */
export function testCurrentEmbed(deps: CommandDeps): Promise<string | undefined> {
  const { history, width } = deps.getState();
  return reportExport(
    deps,
    () => {
      const chart = embedDocument(history.present, { runtime: '', width });
      return openTestEmbed(history.present, width, deps.chartExports, chart, exportThemes(deps));
    },
    'Your local embed is ready.',
    'embed',
  );
}

/** Commands without an open chart refuse through reportExport, rather than omit uploaded fonts. */
function exportThemes(deps: CommandDeps): ThemeStore {
  if (!deps.chart) throw new Error('A chart must be open to export its fonts.');
  return deps.chart.themes;
}
