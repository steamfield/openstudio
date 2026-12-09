/**
 * The "Matches two regions" group: each place that names more than one region, with a full-width
 * "Use {region}" button per candidate showing what tells it apart, which runs `map.assignRegion`.
 */
import type { MatchReport } from '@openstudio/core/geography/types';
import type { OperationCall } from '@openstudio/core/operations/types';
import { type JSX, useState } from 'react';
import { CandidateButton } from './CandidateButton';
import { MatchGroup, PlaceRow } from './MatchGroup';
import { RefusalNote } from './RefusalNote';
import type { RegionOption } from './region-options';
import { shownCount } from './region-options';
import { useRowFocus } from './row-focus';
import { ShowMore } from './ShowMore';
import type { MapPress } from './use-map-press';

const GROUP = 'Matches two regions';

/** Props for {@link AmbiguousGroup}. */
export interface AmbiguousGroupProps {
  /** The report's places that match more than one region. */
  places: MatchReport['ambiguous'];
  /** Each region as the region list shows it, by id, for its name and meta. */
  regions: ReadonlyMap<string, RegionOption>;
  /** Runs the group's operations and holds their refusals. */
  mapPress: MapPress;
}

/** The places that match two or more regions, each with a button per region. */
export function AmbiguousGroup({ places, regions, mapPress }: AmbiguousGroupProps): JSX.Element {
  const [pages, setPages] = useState(0);
  const { rowRemoved } = useRowFocus();
  const shown = places.slice(0, shownCount(places.length, pages));
  const keys = shown.map(({ place }) => place);
  return (
    <MatchGroup title={GROUP} count={places.length}>
      {shown.map(({ place, candidates }) => {
        const control = `ambiguous:${place}`;
        return (
          <PlaceRow key={place} title={place} focusKey={{ group: GROUP, key: place }}>
            <div className="grid gap-1">
              {candidates.map((id) => {
                const call: OperationCall = {
                  name: 'map.assignRegion',
                  input: { place, featureId: id },
                };
                return (
                  <CandidateButton
                    key={id}
                    name={regions.get(id)?.label ?? id}
                    meta={regions.get(id)?.meta ?? id}
                    fullWidth
                    pending={mapPress.pendingFor(control, call)}
                    isDisabled={mapPress.pendingFor(control) !== undefined}
                    onPress={async () => {
                      const outcome = await mapPress.press(control, call);
                      if (outcome.status === 'applied') rowRemoved(GROUP, place, keys);
                    }}
                  />
                );
              })}
            </div>
            <RefusalNote message={mapPress.refusalFor(control)} />
          </PlaceRow>
        );
      })}
      <ShowMore hidden={places.length - shown.length} onPress={() => setPages(pages + 1)} />
    </MatchGroup>
  );
}
