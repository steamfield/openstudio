/**
 * The tables demo's rows, built from the stored OpenData shares: one per
 * source, with its kind and the change since 2015 rounded to the data's one decimal.
 */
import { describe, expect, it } from 'vitest';
import { ENERGY_ROWS } from '../../../landing/tables';

describe('the energy table rows', () => {
  it('has one row per source with its kind, its 2015 and 2024 shares and the change between them', () => {
    expect(ENERGY_ROWS).toEqual([
      { source: 'Coal', kind: 'Fossil', share2015: 28.9, share2024: 26.2, change: -2.7 },
      { source: 'Oil', kind: 'Fossil', share2015: 33.9, share2024: 31.5, change: -2.4 },
      { source: 'Gas', kind: 'Fossil', share2015: 23, share2024: 23.6, change: 0.6 },
      { source: 'Nuclear', kind: 'Low-carbon', share2015: 4.3, share2024: 3.9, change: -0.4 },
      { source: 'Renewables', kind: 'Low-carbon', share2015: 10, share2024: 14.8, change: 4.8 },
    ]);
  });
});
