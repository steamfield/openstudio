/** Regression coverage for Refine control read-back. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { rates } from '../../test/fixtures/phase-3-projects';
import { REFINE_CONTROLS } from './controls';

describe('Refine controls regressions', () => {
  it('reads an empty title from a hidden axis', () => {
    const control = REFINE_CONTROLS['axis.setTitle'];
    const chart: ChartSpec = {
      ...rates,
      encoding: {
        ...rates.encoding,
        y: { field: 'Rate', type: 'quantitative', axis: false },
      },
    };
    expect(control.read(chart, { axis: 'y', title: 'old' })).toEqual({ axis: 'y', title: '' });
  });
});
