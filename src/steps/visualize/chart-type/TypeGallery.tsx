import { type JSX, useState } from 'react';
import { useAuthoringDraft } from '../../../AuthoringDrafts';
import { type Composition, type CompositionRoles, compose } from '../../../composition';
import type { SupportedSpec } from '../../../Preview';
import { Tile } from '../../../ui';
import { ChartThumbnail } from '../../ChartThumbnail';
import {
  COMPOSITION_GROUPS,
  compositionFit,
  compositionOf,
  defaultRoles,
  TILE_NAMES,
} from './gallery';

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
  const [roles] = useAuthoringDraft<CompositionRoles>('composition.roles', defaultRoles(spec));
  const [error, setError] = useState('');
  const current = compositionOf(spec);

  const pick = (kind: Composition) => {
    try {
      onChange(compose(spec, kind, roles));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  return (
    <div className="grid">
      {COMPOSITION_GROUPS.map((group) => (
        <section key={group.name} className="grid gap-2 border-t border-line p-3">
          <h2 className="type-label-strong m-0 text-ink">{group.name}</h2>
          <fieldset
            aria-label={group.name}
            className="m-0 grid min-w-0 grid-cols-3 gap-2 border-0 p-0"
          >
            {group.kinds.map((kind) => (
              <Tile
                key={kind}
                name={TILE_NAMES[kind]}
                hint={current === kind ? 'In use' : undefined}
                thumbnail={<ChartThumbnail kind={kind} />}
                isSelected={current === kind}
                disabledReason={compositionFit(kind, spec)}
                onPress={() => pick(kind)}
              />
            ))}
          </fieldset>
        </section>
      ))}
      {error && (
        <p role="alert" className="type-caption px-3 pb-3 text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
