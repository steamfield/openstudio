/**
 * The "Matches two regions" group: each place that names more than one region, with a full-width
 * "Use {region}" button per candidate showing its code, which runs `map.assignRegion`.
 */
import type { MatchReport } from '@openstudio/core/geography/types';
import { type JSX, useState } from 'react';
import { Button } from '../../../../../ui';
import { MatchGroup, PlaceRow } from './MatchGroup';
import { formatCount } from './match-view';
import { RefusalNote } from './RefusalNote';
import { shownCount } from './region-options';
import type { MapPress } from './use-map-press';

/** Props for {@link AmbiguousGroup}. */
export interface AmbiguousGroupProps {
  /** The report's places that match more than one region. */
  places: MatchReport['ambiguous'];
  /** The name the report shows for each region id. */
  names: ReadonlyMap<string, string>;
  /** Runs the group's operations and holds their refusals. */
  mapPress: MapPress;
}

/** One candidate region as a button: "Use Baltimore city" with its code at the end. */
function CandidateButton({ name, id, onPress }: { name: string; id: string; onPress(): void }) {
  return (
    <Button onPress={onPress}>
      <span className="flex w-full items-baseline gap-2">
        <span className="min-w-0 truncate">{`Use ${name}`}</span>
        <span className="type-data ml-auto text-muted">{id}</span>
      </span>
    </Button>
  );
}

/** The places that match two or more regions, each with a button per region. */
export function AmbiguousGroup({ places, names, mapPress }: AmbiguousGroupProps): JSX.Element {
  const [pages, setPages] = useState(0);
  const shown = places.slice(0, shownCount(places.length, pages));
  const hidden = places.length - shown.length;
  return (
    <MatchGroup title="Matches two regions" count={places.length}>
      {shown.map(({ place, candidates }) => {
        const control = `ambiguous:${place}`;
        return (
          <PlaceRow key={place} title={place}>
            <div className="grid gap-1">
              {candidates.map((id) => (
                <CandidateButton
                  key={id}
                  id={id}
                  name={names.get(id) ?? id}
                  onPress={() =>
                    mapPress.press(control, {
                      name: 'map.assignRegion',
                      input: { place, featureId: id },
                    })
                  }
                />
              ))}
            </div>
            <RefusalNote message={mapPress.refusalFor(control)} />
          </PlaceRow>
        );
      })}
      {hidden > 0 && (
        <div className="flex">
          <Button variant="ghost" onPress={() => setPages(pages + 1)}>
            {`Show ${formatCount(hidden)} more`}
          </Button>
        </div>
      )}
    </MatchGroup>
  );
}
