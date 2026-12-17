/** Local choices for one chart and one portable social target. */
import type { LegendPosition } from '@opendata-ai/openchart-core';
import type { SocialTarget } from './social-sizes';
import type { SupportedSpec } from './spec-kind';

/** Only authored exceptions are persisted. */
export interface SocialLayout {
  target: SocialTarget;
  noteOffsets?: { annotationId: string; dx: number; dy: number }[];
  legendPosition?: LegendPosition | 'auto';
}

/** Derive one target without writing the base. */
export function resolveSocialSpec(_source: SupportedSpec, _layout: SocialLayout): SupportedSpec {
  throw new Error('Not implemented');
}
