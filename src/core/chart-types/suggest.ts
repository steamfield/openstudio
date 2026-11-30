/** Suggestion ranking contract for gallery chart types. */

import type { DesignQuestion } from '@opendata-ai/openchart-core';
import type { ColumnProfile, GalleryTypeId } from './types';

/**
 * Lists gallery types by the profile ranking; question filtering starts in phase 4.
 * @throws Never.
 */
export function suggestChartTypes(
  profile: ColumnProfile,
  _question?: DesignQuestion,
): GalleryTypeId[] {
  if (profile.dates >= 1 && profile.numbers >= 1) return ['line', 'area', 'column'];
  if (profile.texts >= 1 && profile.numbers >= 1) return ['bar', 'column', 'donut'];
  if (profile.numbers >= 2) return ['point', 'histogram'];
  if (profile.numbers === 1) return ['histogram'];
  return [];
}
