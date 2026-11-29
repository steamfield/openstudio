/** Whether a table is wider than the phone preview in its phone layout. Pure. */

import type { TableSpec } from '@opendata-ai/openchart-core';

/** The toolbar's Phone preset width in pixels (`WIDTH_PRESETS` in `src/editor/CanvasToolbar.tsx`). */
export const PHONE_PREVIEW_WIDTH = 320;

/**
 * True only when `mobileLayout` is `scroll` and the columns' minimum widths sum past `width`. A
 * column's minimum is the width `compileTable` resolves for sparkline, image, flag and
 * explicit-width columns; for any other column, the larger of the engine's minimum column width
 * and its widest unbreakable word among the heading and first-page cells, plus compact padding.
 */
export function overflowsPhone(_spec: TableSpec, _width: number = PHONE_PREVIEW_WIDTH): boolean {
  throw new Error('not implemented');
}
