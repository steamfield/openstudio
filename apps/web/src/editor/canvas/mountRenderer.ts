/** The drawn layout consumed by the editor's design review. */
import type { ChartLayout } from '@opendata-ai/openchart-core';

export type PreviewRenderer =
  | { kind: 'chart'; instance: { layout: ChartLayout } }
  | { kind: 'table' | 'map' };
