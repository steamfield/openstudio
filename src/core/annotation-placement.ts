/** Compares authored notes with the engine's drawn notes. */
import type { ChartLayout, ChartSpec } from '@opendata-ai/openchart-core';
/** Returns ids of notes absent from the layout. @throws Error Until implemented. */
export function unplacedAnnotationIds(_chart: ChartSpec, _layout: ChartLayout): string[] {
  throw new Error('not implemented');
}
