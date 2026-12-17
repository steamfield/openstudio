/** Numeric choices follow the same rules as a rendered table. */
import { expect, test } from 'vitest';
import { tableSpec } from '../../test/generate/tables-custom';
import { totalChoices } from './totals';

test('offers only summable columns, preserving partial settings and repeated positions', () => {
  const table = tableSpec(
    [
      { Year: 2024, Zip: 43201, Trips: null, Route: 7, Wait: 1 },
      { Year: 2025, Zip: 45611, Trips: 200, Route: 19, Wait: 3 },
    ],
    {
      columns: [
        { key: 'Year' },
        { key: 'Zip' },
        { key: 'Trips', bar: {} },
        { key: 'Route', total: false },
        { key: 'Wait', delta: {} },
        { key: 'Trips', heatmap: {}, label: 'Ridership', total: true },
      ],
    },
  );
  expect(totalChoices(table)).toEqual([
    { index: 2, key: 'Trips', heading: 'Trips', selected: true },
    { index: 3, key: 'Route', heading: 'Route', selected: false },
    { index: 5, key: 'Trips', heading: 'Ridership', selected: true },
  ]);
});
