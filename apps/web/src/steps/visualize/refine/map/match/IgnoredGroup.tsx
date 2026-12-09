/**
 * The places the author left off the map, under a collapsed "Left off the map" disclosure, each
 * with Put back (`map.ignorePlace` with `ignored: false`).
 */
import { type JSX, useState } from 'react';
import { Button, Disclosure } from '../../../../../ui';
import { formatCount } from './match-view';
import { RefusalNote } from './RefusalNote';
import type { MapPress } from './use-map-press';

/** Props for {@link IgnoredGroup}. */
export interface IgnoredGroupProps {
  /** The places left off the map, as the match lists them. */
  places: readonly string[];
  /** Runs Put back and holds its refusals. */
  mapPress: MapPress;
}

/** The disclosure of places left off the map, closed until the author opens it. */
export function IgnoredGroup({ places, mapPress }: IgnoredGroupProps): JSX.Element {
  const [open, setOpen] = useState(false);
  // A closed panel keeps its content in the page, hidden; rendering the rows only while open keeps
  // a place that was put back from being found twice.
  return (
    <Disclosure
      label={`Left off the map (${formatCount(places.length)})`}
      isExpanded={open}
      onExpandedChange={setOpen}
    >
      {open && (
        <ul className="type-body grid text-ink">
          {places.map((place) => {
            const control = `ignored:${place}`;
            return (
              <li key={place} className="grid gap-1 border-b border-line py-1">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 break-words">{place === '' ? 'No place' : place}</span>
                  <span className="ml-auto shrink-0">
                    <Button
                      variant="ghost"
                      aria-label={`Put ${place === '' ? 'No place' : place} back on the map`}
                      onPress={() =>
                        mapPress.press(control, {
                          name: 'map.ignorePlace',
                          input: { places: [place], ignored: false },
                        })
                      }
                    >
                      Put back
                    </Button>
                  </span>
                </div>
                <RefusalNote message={mapPress.refusalFor(control)} />
              </li>
            );
          })}
        </ul>
      )}
    </Disclosure>
  );
}
