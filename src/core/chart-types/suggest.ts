/** Suggestion ranking contract for gallery chart types. */

import type { DesignQuestion } from '@opendata-ai/openchart-core';
import type { ColumnProfile, GalleryTypeId } from './types';

/**
 * Lists fitting gallery types in suggestion order; question filtering starts in phase 4.
 * @throws {Error} Until the scaffold is implemented.
 */
export function suggestChartTypes(
  _profile: ColumnProfile,
  _question?: DesignQuestion,
): GalleryTypeId[] {
  throw new Error('not implemented');
}
