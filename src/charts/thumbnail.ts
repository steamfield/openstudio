/** Generates compact SVG thumbnails for charts stored in the library. */

import type { SupportedSpec } from '../core/spec-kind';

/**
 * Renders a 128x80 SVG thumbnail of `spec` without chrome, annotations or animation.
 * Returns null for tables, renders over 16 KB, or specs that throw during render.
 */
export function thumbnailFor(_spec: SupportedSpec): string | null {
  throw new Error('not implemented: thumbnailFor');
}
