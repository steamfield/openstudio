/**
 * The "Not matched" group: each place with a "Use {region}" button per near match the report
 * found, a searchable region Combobox (`map.assignRegion`) and Leave off (`map.ignorePlace`),
 * then "Leave all N off the map" as one step. A long list shows three places, then a page at a
 * time, and a search field finds a place in all of them.
 */
import type { MatchReport } from '@openstudio/core/geography/types';
import { type JSX, useState } from 'react';
import { Input, SearchField } from 'react-aria-components';
import { Button, Combobox, type ComboboxOption } from '../../../../../ui';
import { CandidateButton } from './CandidateButton';
import { MatchGroup, PlaceRow } from './MatchGroup';
import { formatCount } from './match-view';
import { RefusalNote } from './RefusalNote';
import { FIRST_SHOWN, placesMatching, shownCount } from './region-options';
import type { MapPress } from './use-map-press';

/** Props for {@link UnmatchedGroup}. */
export interface UnmatchedGroupProps {
  /** The report's unmatched places, in table order. */
  places: MatchReport['unmatched'];
  /** The regions a place can be matched to. */
  regions: readonly ComboboxOption<string>[];
  /** Runs the group's operations and holds their refusals. */
  mapPress: MapPress;
}

const SEARCH_CLASSES =
  'type-body h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink ' +
  'placeholder:text-muted transition-chrome data-hovered:border-line-strong ' +
  'data-focus-visible:focus-ring [&::-webkit-search-cancel-button]:hidden';

/** The words for a place whose cell is empty, which has no text of its own. */
const EMPTY_PLACE = 'No place';
const LEAVE_ALL = 'leave-all';

/** How a place reads in its row and in its controls' names. */
function shownPlace(place: string): string {
  return place === '' ? EMPTY_PLACE : place;
}

const rowsNote = (rows: number) => (rows === 1 ? '1 row' : `${formatCount(rows)} rows`);

type RowProps = UnmatchedGroupProps['places'][number] & Omit<UnmatchedGroupProps, 'places'>;

/** A "Use {region}" button for each region the place most likely meant. */
function NearButtons({ place, near = [], regions, mapPress }: RowProps): JSX.Element | null {
  if (near.length === 0) return null;
  return (
    <div className="grid gap-1">
      {near.map((featureId) => {
        const region = regions.find(({ value }) => value === featureId);
        return (
          <CandidateButton
            key={featureId}
            name={region?.label ?? featureId}
            code={region?.meta}
            onPress={() =>
              mapPress.press(`place:${place}`, {
                name: 'map.assignRegion',
                input: { place, featureId },
              })
            }
          />
        );
      })}
    </div>
  );
}

/** One unmatched place with its near matches, region Combobox and Leave off. */
function UnmatchedRow(props: RowProps): JSX.Element {
  const { place, rows, regions, mapPress } = props;
  const name = shownPlace(place);
  const control = `place:${place}`;
  return (
    <PlaceRow title={name} note={rowsNote(rows)}>
      <NearButtons {...props} />
      <div className="flex items-center gap-2">
        <Combobox
          label={`Region for ${name}`}
          placeholder="Choose a region"
          options={regions}
          value={null}
          onChange={(featureId) =>
            mapPress.press(control, { name: 'map.assignRegion', input: { place, featureId } })
          }
        />
        <Button
          aria-label={`Leave ${name} off the map`}
          onPress={() =>
            mapPress.press(control, {
              name: 'map.ignorePlace',
              input: { places: [place], ignored: true },
            })
          }
        >
          Leave off
        </Button>
      </div>
      <RefusalNote message={mapPress.refusalFor(control)} />
    </PlaceRow>
  );
}

/** The places that did not match, with a fix for each and one for all of them. */
export function UnmatchedGroup({ places, regions, mapPress }: UnmatchedGroupProps): JSX.Element {
  const [query, setQuery] = useState('');
  const [pages, setPages] = useState(0);
  const found = placesMatching(places, query);
  const shown = found.slice(0, shownCount(found.length, pages));
  const hidden = found.length - shown.length;
  const total = formatCount(places.length);
  return (
    <MatchGroup title="Not matched" count={places.length}>
      {places.length > FIRST_SHOWN && (
        <SearchField
          aria-label="Find a place that is not matched"
          value={query}
          onChange={setQuery}
        >
          <Input placeholder="Find a place" className={SEARCH_CLASSES} />
        </SearchField>
      )}
      {shown.map((place) => (
        <UnmatchedRow key={place.place} {...place} regions={regions} mapPress={mapPress} />
      ))}
      {hidden > 0 && (
        <div className="flex">
          <Button variant="ghost" onPress={() => setPages(pages + 1)}>
            {`Show ${formatCount(hidden)} more`}
          </Button>
        </div>
      )}
      <div className="grid justify-items-start gap-1">
        <Button
          onPress={() =>
            mapPress.press(LEAVE_ALL, {
              name: 'map.ignorePlace',
              input: { places: places.map(({ place }) => place), ignored: true },
            })
          }
        >
          {`Leave all ${total} off the map`}
        </Button>
        <p className="type-caption text-muted">Each one can be put back from Left off the map.</p>
        <RefusalNote message={mapPress.refusalFor(LEAVE_ALL)} />
      </div>
    </MatchGroup>
  );
}
