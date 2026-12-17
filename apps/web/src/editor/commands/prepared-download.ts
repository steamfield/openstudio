/**
 * Data's prepared-rows download. Unlike reader files these are the working rows, but they still
 * must not hand out the previous rows a broken recipe left in place.
 */

import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { ProjectFormatError } from '@openstudio/core/errors';
import { requireCurrentRows } from '@openstudio/core/preparation';
import type { CommandDeps } from './commands';
import { saveFile } from './downloads';

/** Data's prepared-rows download formats. */
export type PreparedFormat = 'csv' | 'json';

/**
 * Downloads the prepared rows, as they are when the command runs, as `prepared.csv` or
 * `prepared.json`. A refusal shows in the notice row, since the Download menu has no place of its
 * own for one.
 */
export function downloadPrepared(deps: CommandDeps, format: PreparedFormat): void {
  let project: ReturnType<typeof requireCurrentRows>;
  try {
    project = requireCurrentRows(deps.getState().history.present);
  } catch (error) {
    if (!(error instanceof ProjectFormatError)) throw error;
    deps.dispatch({ type: 'noticeShown', tone: 'warning', message: error.message });
    return;
  }
  const rows = project.spec.data;
  if (format === 'csv') saveFile(exportCSV(rows), 'prepared.csv', 'text/csv');
  else saveFile(JSON.stringify(rows, null, 2), 'prepared.json');
}
