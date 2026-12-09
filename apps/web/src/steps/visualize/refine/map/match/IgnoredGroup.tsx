/**
 * The places the author left off the map, under a collapsed "Left off the map" disclosure, each
 * with Put back (`map.ignorePlace` with `ignored: false`). A long list shows a page at a time, as
 * the Not matched group does, so leaving 3,000 places off never renders 3,000 rows at once.
 */

import { groupedCount } from '@openstudio/core/geography/wording';
import { type JSX, useState } from 'react';
import { Button, Disclosure } from '../../../../../ui';
import { RefusalNote } from './RefusalNote';
import { shownCount } from './region-options';
import { useRowFocus } from './row-focus';
import { ShowMore } from './ShowMore';
import type { MapPress } from './use-map-press';

const GROUP = 'Left off the map';

/** Props for {@link IgnoredGroup}. */
export interface IgnoredGroupProps {
  /** The places left off the map, as the match lists them. */
  places: readonly string[];
  /** Runs Put back and holds its refusals. */
  mapPress: MapPress;
}

/** One place left off the map with its Put back. */
function IgnoredRow({
  place,
  mapPress,
  onPutBack,
}: {
  place: string;
  mapPress: MapPress;
  onPutBack(): void;
}) {
  const { rowRef } = useRowFocus();
  const control = `ignored:${place}`;
  const name = place === '' ? 'No place' : place;
  return (
    <li ref={rowRef(GROUP, place)} className="grid gap-1 border-b border-line py-1">
      <div className="flex items-center gap-2">
        <span className="min-w-0 break-words">{name}</span>
        <span className="ml-auto shrink-0">
          <Button variant="ghost" aria-label={`Put ${name} back on the map`} onPress={onPutBack}>
            Put back
          </Button>
        </span>
      </div>
      <RefusalNote message={mapPress.refusalFor(control)} />
    </li>
  );
}

/** The disclosure of places left off the map, closed until the author opens it. */
export function IgnoredGroup({ places, mapPress }: IgnoredGroupProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState(0);
  const { rowRemoved } = useRowFocus();
  const shown = places.slice(0, shownCount(places.length, pages));
  const putBack = async (place: string) => {
    const outcome = await mapPress.press(`ignored:${place}`, {
      name: 'map.ignorePlace',
      input: { places: [place], ignored: false },
    });
    if (outcome.status === 'applied') rowRemoved(GROUP, place, shown);
  };
  // A closed panel keeps its content in the page, hidden; rendering the rows only while open keeps
  // a place that was put back from being found twice.
  return (
    <Disclosure
      label={`${GROUP} (${groupedCount(places.length)})`}
      isExpanded={open}
      onExpandedChange={setOpen}
    >
      {open && (
        <>
          <ul className="type-body grid text-ink">
            {shown.map((place) => (
              <IgnoredRow
                key={place}
                place={place}
                mapPress={mapPress}
                onPutBack={() => void putBack(place)}
              />
            ))}
          </ul>
          <ShowMore hidden={places.length - shown.length} onPress={() => setPages(pages + 1)} />
        </>
      )}
    </Disclosure>
  );
}
