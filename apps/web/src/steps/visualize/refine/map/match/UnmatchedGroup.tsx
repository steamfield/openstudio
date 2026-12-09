/**
 * The "Not matched" group: each place with a "Use {region}" button per near match the report
 * found, on its own line above a searchable region Combobox (`map.assignRegion`) and Leave off
 * (`map.ignorePlace`), then, for two places or more, "Leave all N off the map" as one step. A
 * long list shows three places, then a page at a time, and a search field finds a place in all
 * of them.
 */
import { nameKey } from '@openstudio/core/geography/name-key';
import type { MatchReport } from '@openstudio/core/geography/types';
import { groupedCount } from '@openstudio/core/geography/wording';
import type { OperationCall } from '@openstudio/core/operations/types';
import { type JSX, useMemo, useState } from 'react';
import { Button, Combobox } from '../../../../../ui';
import { SearchInput } from '../../../../../ui/SearchInput';
import { CandidateButton } from './CandidateButton';
import { MatchGroup, PlaceRow } from './MatchGroup';
import { RefusalNote } from './RefusalNote';
import {
  FIRST_SHOWN,
  placesMatching,
  type RegionOption,
  shownCount,
  TAKEN_NOTE,
} from './region-options';
import { useRowFocus } from './row-focus';
import { ShowMore } from './ShowMore';
import type { MapPress } from './use-map-press';

const GROUP = 'Not matched';

/** Props for {@link UnmatchedGroup}. */
export interface UnmatchedGroupProps {
  /** The report's unmatched places, in table order. */
  places: MatchReport['unmatched'];
  /** The regions a place can be matched to, in the order one place lists them. */
  regionsFor(place: string): readonly RegionOption[];
  /** Each region as the list shows it, by id, for a near match's name and meta. */
  regions: ReadonlyMap<string, RegionOption>;
  /** Runs the group's operations and holds their refusals. */
  mapPress: MapPress;
}

/** The words for a place whose cell is empty, which has no text of its own. */
const EMPTY_PLACE = 'No place';
const LEAVE_ALL = 'leave-all';

/** How a place reads in its row and in its controls' names. */
function shownPlace(place: string): string {
  return place === '' ? EMPTY_PLACE : place;
}

const rowsNote = (rows: number) => (rows === 1 ? '1 row' : `${groupedCount(rows)} rows`);

type RowProps = UnmatchedGroupProps['places'][number] &
  Omit<UnmatchedGroupProps, 'places'> & {
    /** Presses `call` for this row and moves focus on when the row goes. */
    run(call: OperationCall): void;
  };

/** A near match's meta: the region's own, then "has a row" when another row already has it. */
function nearMeta(meta: string | undefined, taken: boolean): string | undefined {
  if (!taken) return meta;
  return meta ? `${meta} · ${TAKEN_NOTE}` : TAKEN_NOTE;
}

/** A "Use {region}" button for each region the place most likely meant, sized to its words. */
function NearButtons({
  place,
  near = [],
  taken = [],
  regions,
  mapPress,
  run,
}: RowProps): JSX.Element | null {
  if (near.length === 0) return null;
  const control = `place:${place}`;
  return (
    <div className="flex flex-wrap gap-2">
      {near.map((featureId) => {
        const call: OperationCall = { name: 'map.assignRegion', input: { place, featureId } };
        return (
          <CandidateButton
            key={featureId}
            name={regions.get(featureId)?.label ?? featureId}
            meta={nearMeta(regions.get(featureId)?.meta, taken.includes(featureId))}
            pending={mapPress.pendingFor(control, call)}
            isDisabled={mapPress.pendingFor(control) !== undefined}
            onPress={() => run(call)}
          />
        );
      })}
    </div>
  );
}

/** One unmatched place with its near matches, region Combobox and Leave off. */
function UnmatchedRow(props: RowProps): JSX.Element {
  const { place, rows, regionsFor, mapPress, run } = props;
  const name = shownPlace(place);
  const control = `place:${place}`;
  const options = useMemo(() => regionsFor(place), [regionsFor, place]);
  const leaveOff: OperationCall = {
    name: 'map.ignorePlace',
    input: { places: [place], ignored: true },
  };
  return (
    <PlaceRow title={name} note={rowsNote(rows)} focusKey={{ group: GROUP, key: place }}>
      <NearButtons {...props} />
      <div className="flex items-center gap-2">
        <Combobox
          label={`Region for ${name}`}
          placeholder="Choose a region"
          options={options}
          value={null}
          isDisabled={mapPress.pendingFor(control) !== undefined}
          fold={nameKey}
          onChange={(featureId) => run({ name: 'map.assignRegion', input: { place, featureId } })}
        />
        <Button
          aria-label={`Leave ${name} off the map`}
          isDisabled={mapPress.pendingFor(control) !== undefined}
          onPress={() => run(leaveOff)}
        >
          Leave off
        </Button>
      </div>
      <RefusalNote message={mapPress.refusalFor(control)} />
    </PlaceRow>
  );
}

/** "Leave all N off the map" with what it does and that each one can come back; two places up. */
function LeaveAll({ places, mapPress }: Pick<UnmatchedGroupProps, 'places' | 'mapPress'>) {
  if (places.length < 2) return null;
  return (
    <div className="grid justify-items-start gap-1">
      <Button
        onPress={() =>
          mapPress.press(LEAVE_ALL, {
            name: 'map.ignorePlace',
            input: { places: places.map(({ place }) => place), ignored: true },
          })
        }
      >
        {`Leave all ${groupedCount(places.length)} off the map`}
      </Button>
      <p className="type-caption text-muted">Each one can be put back from Left off the map.</p>
      <RefusalNote message={mapPress.refusalFor(LEAVE_ALL)} />
    </div>
  );
}

/** The places that did not match, with a fix for each and one for all of them. */
export function UnmatchedGroup(props: UnmatchedGroupProps): JSX.Element {
  const { places, mapPress } = props;
  const { rowRemoved } = useRowFocus();
  const [query, setQuery] = useState('');
  const [pages, setPages] = useState(0);
  const found = placesMatching(places, query);
  const shown = found.slice(0, shownCount(found.length, pages));
  const keys = shown.map(({ place }) => place);
  const runFor = (place: string) => async (call: OperationCall) => {
    const outcome = await mapPress.press(`place:${place}`, call);
    if (outcome.status === 'applied') rowRemoved(GROUP, place, keys);
  };
  return (
    <MatchGroup title={GROUP} count={places.length}>
      {places.length > FIRST_SHOWN && (
        <SearchInput
          label="Find a place that is not matched"
          placeholder="Find a place"
          value={query}
          onChange={setQuery}
        />
      )}
      {shown.map((place) => (
        <UnmatchedRow key={place.place} {...props} {...place} run={runFor(place.place)} />
      ))}
      <ShowMore hidden={found.length - shown.length} onPress={() => setPages(pages + 1)} />
      <LeaveAll places={places} mapPress={mapPress} />
    </MatchGroup>
  );
}
