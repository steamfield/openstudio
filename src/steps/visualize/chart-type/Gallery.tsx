import type { JSX } from 'react';
import type { SupportedSpec } from '../../../Preview';

/**
 * Lane b. The grouped chart-type tiles under the suggestions.
 *
 * Contract:
 * - One `role="group"` per `COMPOSITION_GROUPS` entry, named by the group, with
 *   the name in `type-label-strong` over a `grid-cols-3 gap-2` of Tiles.
 * - A Tile per composition, named by `TILE_NAMES`, drawn with `ChartThumbnail`;
 *   selected when `compositionOf(spec) === kind`, with the hint "In use";
 *   `disabledReason={compositionFit(kind, spec)}`.
 * - Pressing a tile calls `compose(spec, kind, roles)` with the shared
 *   'composition.roles' draft, then `onChange`. A throw shows its message under
 *   the gallery as `role="alert"` and leaves the chart unchanged.
 */

/** Props for {@link Gallery}. */
export interface GalleryProps {
  /** The current document's visualization. */
  spec: SupportedSpec;
  /** Commits the re-composed visualization. */
  onChange(spec: SupportedSpec): void;
}

/** The chart-type gallery. */
export function Gallery({ spec, onChange }: GalleryProps): JSX.Element {
  void spec;
  void onChange;
  return <div data-stub="Gallery" />;
}
