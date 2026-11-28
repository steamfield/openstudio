import { type JSX, useId, useMemo } from 'react';
import type { Composition } from '../../../composition';
import type { SupportedSpec } from '../../../Preview';
import { Tile } from '../../../ui';
import { ChartThumbnail } from '../../ChartThumbnail';
import {
  COMPOSITION_GROUPS,
  compositionFits,
  compositionOf,
  pickedSpec,
  TILE_NAMES,
} from './gallery';
import { useCommitFailure } from './useCommitFailure';
import { useCompositionRoles } from './useCompositionRoles';

/**
 * Lane b. The grouped chart-type tiles under the suggestions.
 *
 * Contract:
 * - A caption first says that a new type resets axes, labels and annotations.
 * - One `role="group"` per `COMPOSITION_GROUPS` entry, named by its visible
 *   `type-label-strong` heading, over a `grid-cols-3 gap-2` of Tiles.
 * - A Tile per composition, named by `TILE_NAMES`, drawn with `ChartThumbnail`;
 *   selected when `compositionOf(spec) === kind`, with the hint "In use";
 *   disabled with the reason from `compositionFits(spec)`.
 * - Pressing a tile commits `pickedSpec(spec, kind, roles)` with the shared
 *   roles of {@link useCompositionRoles}; the tile in use does nothing. A throw
 *   leaves the chart unchanged and shows its message under the gallery as
 *   `role="alert"` until the chart changes.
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
  const headingId = useId();
  const [roles] = useCompositionRoles(spec);
  const { failure, attempt } = useCommitFailure(spec);
  const fits = useMemo(() => compositionFits(spec), [spec]);
  const current = compositionOf(spec);

  const pick = (kind: Composition) =>
    attempt(() => {
      const next = pickedSpec(spec, kind, roles);
      if (next) onChange(next);
    });

  return (
    <div className="grid border-t border-line">
      <p className="type-caption m-0 px-3 pt-3 text-muted">
        Axes, labels and annotations are reset for the new composition; Undo restores them.
      </p>
      {COMPOSITION_GROUPS.map((group, index) => (
        <section
          key={group.name}
          className="grid gap-2 border-t border-line p-3 first-of-type:border-t-0"
        >
          <h2 id={`${headingId}-${index}`} className="type-label-strong m-0 text-ink">
            {group.name}
          </h2>
          <fieldset
            aria-labelledby={`${headingId}-${index}`}
            className="m-0 grid min-w-0 grid-cols-3 gap-2 border-0 p-0"
          >
            {group.kinds.map((kind) => (
              <Tile
                key={kind}
                name={TILE_NAMES[kind]}
                hint={current === kind ? 'In use' : undefined}
                thumbnail={<ChartThumbnail kind={kind} />}
                isSelected={current === kind}
                disabledReason={fits[kind]}
                onPress={() => pick(kind)}
              />
            ))}
          </fieldset>
        </section>
      ))}
      {failure && (
        <p key={failure.attempt} role="alert" className="type-caption px-3 pb-3 text-danger">
          {failure.message}
        </p>
      )}
    </div>
  );
}
