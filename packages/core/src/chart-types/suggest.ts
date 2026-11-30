/** Suggestion ranking contract for gallery chart types. */

import type { DesignQuestion } from '@opendata-ai/openchart-core';
import { chartTypeDef } from './registry';
import type { ColumnProfile, GalleryTypeId } from './types';

const QUESTION_CANDIDATES: Record<DesignQuestion, readonly GalleryTypeId[]> = {
  comparison: ['bar', 'column', 'grouped-bar', 'dot', 'lollipop'],
  change: ['line', 'area', 'column', 'stacked-area'],
  distribution: ['histogram', 'dot', 'range'],
  composition: ['donut', 'pie', 'stacked-column', 'stacked-bar'],
  relationships: ['point'],
  geography: [],
};

/**
 * Lists up to three fitting types for a question, or the default profile ranking.
 * @throws Never.
 */
export function suggestChartTypes(
  profile: ColumnProfile,
  question?: DesignQuestion,
): GalleryTypeId[] {
  if (question)
    return QUESTION_CANDIDATES[question]
      .filter((id) => chartTypeDef(id)?.fits(profile) === undefined)
      .slice(0, 3);
  if (profile.dates >= 1 && profile.numbers >= 1) return ['line', 'area', 'column'];
  if (profile.texts >= 1 && profile.numbers >= 1) return ['bar', 'column', 'donut'];
  if (profile.numbers >= 2) return ['point', 'histogram'];
  if (profile.numbers === 1) return ['histogram'];
  return [];
}
