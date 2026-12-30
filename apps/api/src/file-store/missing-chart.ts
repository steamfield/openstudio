/** The refusal that keeps a missing chart's conversation and filing out of an unrelated chart. */

import { StaleWriteError } from '@openstudio/library/errors';

/** A new chart asked for the id of a chart whose file left the folder and may come back. */
export class MissingChartError extends StaleWriteError {
  constructor(id: string) {
    super(
      `${id} belongs to a chart whose file is missing from this folder. Bring the file back, or choose another id.`,
      null,
    );
  }
}
