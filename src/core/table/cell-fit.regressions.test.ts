/** Regressions for the "Show as" fit found in review. */

import { expect, it } from 'vitest';
import { cellVisualizationFit } from './cell-fit';

it('says a table with no columns has none when asked for a column', () => {
  expect(() => cellVisualizationFit({ type: 'table', data: [], columns: [] }, 0)).toThrow(
    new RangeError('Column 0 is not in this table, which has no columns.'),
  );
});
