/** Reads the category domain order used by OpenChart. */
import type { ChartSpec } from '@opendata-ai/openchart-core';

/** The categories of a nominal or ordinal axis in OpenChart's domain order. @throws {Error} Until implemented. */
export function categoryOrderOf(_chart: ChartSpec, _axis: 'x' | 'y'): string[] {
  throw new Error('not implemented');
}
