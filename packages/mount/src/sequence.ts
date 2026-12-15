/** Load the optional OpenChart player only when a reader opens a sequence. */
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { createRenderer as createChartRenderer } from './chart';
import type { CreateRenderer } from './renderer';

export const createRenderer: CreateRenderer = (container, spec, options) =>
  createChartRenderer(container, spec, {
    ...options,
    binding: chartSequence(structuredClone(options.sequence)),
  });
