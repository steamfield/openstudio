/**
 * The geography picker: a modal dialog that lists the bundled sets with their source lines and
 * how many of the table's rows each matches, preselects the best one, names the place columns it
 * reads, shows the data checks for the selected set, and applies the choice through the caller.
 * Ranking and the checks' rules live in `geography-ranking.ts`, the columns per set in
 * `use-place-choice.ts`, the list in `GeographySetList` and the column fields in `PlaceFields`.
 * For a symbol map whose table has latitude and longitude columns, the list counts the rows inside
 * each set instead (`coordinate-fit.ts`), and no place columns are read, shown or sent. When the
 * column names give no coordinates, or give two pairs, Latitude and Longitude selects ask for them,
 * and the chosen pair is sent with the choice.
 */
import { profileColumns } from '@openstudio/core/chart-types/assign';
import type { Coordinates } from '@openstudio/core/chart-types/symbol-map';
import { mapDataChecks } from '@openstudio/core/geography/data-checks';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { columnInputSpec } from '@openstudio/core/operations/columns';
import type { UploadMapType } from '@openstudio/core/operations/map-upload';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { GEOGRAPHIES } from '@openstudio/geography/catalog';
import { type JSX, type RefObject, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Input, SearchField } from 'react-aria-components';
import { flushSync } from 'react-dom';
import type { BoundaryRun } from '../../../editor/commands/run-operation';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Dialog, DialogPresence, Notice, Working } from '../../../ui';
import { coordinateFit } from './coordinate-fit';
import { GeographySetList } from './GeographySetList';
import { CheckNotice, type Outcome, OutcomeNotice } from './geography-picker-notices';
import { NO_PLACE_CODES, pickerChecks, rankSets } from './geography-ranking';
import { PickerCoordinateFields } from './PickerCoordinateFields';
import { CoordinatesIntro, CountedColumns } from './PickerIntro';
import { PlaceFields } from './PlaceFields';
import { UploadBoundariesRow } from './UploadBoundariesRow';
import { UploadedSetRow } from './UploadedSetRow';
import { usePickerCoordinates } from './use-picker-coordinates';
import type { PickerMemory } from './use-picker-memory';
import { usePickerSets } from './use-picker-sets';
import { usePlaceChoice } from './use-place-choice';

/** Props for {@link GeographyPicker}. */
export interface GeographyPickerProps {
  /** Whether the dialog is open. */
  isOpen: boolean;
  /** Called when the author closes the dialog with Escape, Cancel or the close button, or after a choice applies. */
  onClose: () => void;
  /** The chart the map is for: its rows rank the sets and feed the data checks. */
  project: StudioProject;
  /** The map type the choice makes or keeps, which names the dialog. Defaults to choropleth. */
  type?: UploadMapType;
  /**
   * The search text and selection, held by the owner so they survive the upload dialog's Back.
   * The owner forgets them when the dialogs close.
   */
  memory: PickerMemory;
  /** Opens the upload dialog from the "Upload boundaries" row; without it the row is not drawn. */
  onUpload?: () => void;
  /**
   * Turns the dialog into the picker for another map type, for the "Make a symbol map" fix on a
   * table of coordinates with no places. Without it that fix has no button.
   */
  onTypeChange?: (type: UploadMapType) => void;
  /**
   * The set the map draws now, selected when the dialog opens instead of the best-matching one,
   * with its place fields filled from the map's match. Absent when the chart is not a map yet.
   */
  current?: BundledGeographyId;
  /**
   * Applies the chosen set: the tile runs `chartType.choose` and Refine runs `map.setGeography`,
   * each through `runOperationWithBoundaries`. `choice.columns` are the place columns, sent only
   * when the author chose ones the map would not choose itself; `choice.coordinates` the latitude
   * and longitude columns a symbol map stands on, sent only when the picker asked for them. `signal` aborts when the dialog closes
   * before the press settles, so the press is dropped. While it is pending the primary button
   * shows the set loading; `applied` closes the dialog, `dropped` keeps it open (with a line saying
   * the chart changed only for the `chart-changed` reason), `not-loaded` shows its sentence with
   * Try again, and `refused` its sentence.
   * Use on the set the map draws, with its own columns, closes without calling this.
   */
  onChosen: (
    id: BundledGeographyId,
    choice: { columns?: string[]; coordinates?: Coordinates },
    signal?: AbortSignal,
  ) => Promise<BoundaryRun>;
}

/** The dialog's title for each map type, which is also its accessible name. */
const TITLES: Record<UploadMapType, string> = {
  choropleth: 'Choose a geography for the map',
  symbolMap: 'Choose a map for the symbols',
};

/** The bundled sets as the list shows them before their name tables load. */
const LISTED = GEOGRAPHIES.map(({ id, name }) => ({ id, name }));

/** Shown when the sets' name tables would not load, so nothing can be ranked or chosen. */
const LIST_FAILED =
  'The list of geographies could not be loaded. Check the connection and try again.';

/** The foot's reason while the picker waits for the author to choose the coordinate columns. */
const COORDINATES_FIRST = 'Choose the coordinate columns first.';
const UPLOAD_SELECTED = 'Your boundaries are in use. Choose a set to replace them.';

/** Shown when a press was dropped because the chart changed while its boundaries loaded. */
const CHART_CHANGED = 'The chart changed while the boundaries loaded. Press Use again.';

const SEARCH_CLASSES =
  'type-body h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink ' +
  'placeholder:text-muted transition-chrome data-hovered:border-line-strong ' +
  'data-focus-visible:focus-ring [&::-webkit-search-cancel-button]:hidden';

/**
 * The geography picker dialog, named for its map type ("Choose a geography for the map", "Choose a
 * map for the symbols"). It mounts only while open, so each opening starts from the ranking, and
 * closing returns focus to what opened it.
 */
export function GeographyPicker(props: GeographyPickerProps): JSX.Element | null {
  const press = useRef<AbortController | undefined>(undefined);
  // Cancel a pending choice when the picker closes, before the form finishes fading.
  useLayoutEffect(() => {
    if (props.isOpen) return () => press.current?.abort();
  }, [props.isOpen]);
  return (
    <DialogPresence>{props.isOpen && <PickerDialog {...props} press={press} />}</DialogPresence>
  );
}

/** The open dialog: the ranked list, the checks for the selected set and the foot's buttons. */
function PickerDialog({
  project,
  type = 'choropleth',
  current,
  onChosen,
  onClose,
  onUpload,
  onTypeChange,
  memory,
  press,
}: GeographyPickerProps & { press: RefObject<AbortController | undefined> }): JSX.Element {
  const { navigate } = useEditor();
  const { sets, listFailed, retryList } = usePickerSets();
  const { picked, setPicked, query, setQuery } = memory;
  const [pending, setPending] = useState<BundledGeographyId | undefined>();
  const [outcome, setOutcome] = useState<Outcome | undefined>();
  const [changed, setChanged] = useState(false);
  const input = useMemo(() => columnInputSpec(project), [project]);
  const fields = useMemo(
    () => Object.fromEntries(profileColumns(input).columns.map(({ field, type }) => [field, type])),
    [input],
  );
  const columns = useMemo(() => Object.keys(fields), [fields]);
  const ranking = useMemo(
    () => sets && rankSets(input.data, columns, sets),
    [input, columns, sets],
  );
  const {
    asking,
    picked: columnsPicked,
    setPicked: setColumnsPicked,
    coordinates,
    swapped,
    swap,
  } = usePickerCoordinates(project, type, fields);
  const fit = useMemo(
    () =>
      coordinates &&
      coordinateFit(
        input.data,
        coordinates,
        LISTED.map(({ id }) => id),
      ),
    [coordinates, input],
  );
  const saved = project.tableSettings?.geography;
  const remembered = saved?.source.kind === 'bundled' ? saved.source.id : undefined;
  const places = usePlaceChoice({
    rows: input.data,
    sets,
    ranking,
    project,
  });
  const best = fit ? fit.best : ranking?.best;
  // On uploaded boundaries the upload stays selected until the author picks a set to replace it.
  const uploaded =
    project.geography?.source?.kind === 'embedded' && mapOf(project.spec) !== undefined;
  const fallback = uploaded ? undefined : (best ?? (sets ? 'world-countries' : undefined));
  const selected = picked ?? current ?? remembered ?? fallback;
  const chosen = sets?.find(({ id }) => id === selected);
  // Symbols placed by coordinates match no places, so the checks read no match.
  const chosenMatch = chosen && !fit ? places.matchOf(chosen.id) : undefined;
  const issues = useMemo(() => {
    if (!chosen || !sets) return [];
    const found = mapDataChecks({
      rows: input.data,
      fields,
      kind: type,
      geography: chosen,
      match: chosenMatch,
      others: sets.filter(({ id }) => id !== chosen.id),
      coordinates,
    });
    // A map that stands on its coordinates swaps them in Refine, so the picker leaves it to that.
    return swap ? found : found.filter(({ code }) => code !== 'coordinates-swapped');
  }, [chosen, sets, input, fields, chosenMatch, type, coordinates, swap]);
  // Until both coordinate columns are chosen nothing places the rows, so nothing is checked.
  const awaitingColumns = asking !== undefined && coordinates === undefined;
  // A weak match is worth counting even when it cannot choose a column automatically.
  const compared = issues.find((issue) => issue.code === 'other-geography')?.comparedPlaces;
  const counts =
    chosen && compared && !chosenMatch
      ? { ...places.counts, [chosen.id]: compared }
      : places.counts;
  const checks =
    chosen && !awaitingColumns
      ? pickerChecks(issues, chosen, counts[chosen.id]?.matched)
      : undefined;
  // With no place column for the chosen set, the counts read a column that is not one.
  const noPlace = checks?.shown.some(({ code }) => NO_PLACE_CODES.includes(code)) ?? false;
  // Asked even while the notice names a better set, so the author can still keep this one.
  const askingColumns =
    checks !== undefined &&
    issues.some(({ code }) => code === 'no-place-column' || code === 'county-needs-state');
  const countedColumns =
    chosen && !noPlace && !fit && !awaitingColumns ? places.columnsOf(chosen.id) : [];
  const choose = async (id: BundledGeographyId) => {
    // Coordinates place the symbols, so the choose sends no place columns beside it.
    const columnsToSend = fit ? undefined : places.toSend(id);
    const coordinatesToSend = fit && (asking || swapped) ? fit.coordinates : undefined;
    if (id === current && columnsToSend === undefined && coordinatesToSend === undefined)
      return onClose();
    const controller = new AbortController();
    press.current = controller;
    setPending(id);
    setOutcome(undefined);
    setChanged(false);
    const run = await onChosen(
      id,
      { columns: columnsToSend, coordinates: coordinatesToSend },
      controller.signal,
    );
    // The author closed the dialog while the press waited: it is gone, so nothing is shown.
    if (controller.signal.aborted) return;
    setPending(undefined);
    if (run.status === 'applied') onClose();
    else if (run.status === 'dropped') setChanged(run.reason === 'chart-changed');
    else setOutcome({ kind: run.status, id, message: run.message });
  };
  const select = (id: BundledGeographyId) => {
    if (pending) return;
    setPicked(id);
    setOutcome(undefined);
    setChanged(false);
  };
  const finish = useRef<HTMLButtonElement>(null);
  const selectAndFocus = (id: BundledGeographyId) => {
    flushSync(() => select(id));
    finish.current?.focus();
  };
  const needle = query.trim().toLowerCase();
  const shown = (sets ?? LISTED).filter(({ name }) => name.toLowerCase().includes(needle));
  const name = chosen?.name;
  const reason = !sets
    ? undefined
    : awaitingColumns
      ? COORDINATES_FIRST
      : uploaded && !chosen
        ? UPLOAD_SELECTED
        : checks?.blocked;
  const placeFields = chosen && (
    <PlaceFields
      keyParts={chosen.keyParts}
      columns={columns}
      value={places.columnsOf(chosen.id)}
      onChange={(next) => places.edit(chosen.id, next)}
    />
  );
  return (
    <Dialog
      title={TITLES[type]}
      isOpen
      onOpenChange={(open) => !open && onClose()}
      actions={
        <>
          {reason && <p className="type-caption mr-auto self-center text-muted">{reason}</p>}
          <Button onPress={onClose}>Cancel</Button>
          <Button
            ref={finish}
            variant="primary"
            isDisabled={!chosen || reason !== undefined || pending !== undefined}
            onPress={() => chosen && void choose(chosen.id)}
          >
            {pending ? `Loading ${name}` : `Use ${name ?? 'a geography'}`}
          </Button>
        </>
      }
    >
      {fit && !asking && <CoordinatesIntro coordinates={fit.coordinates} missing={fit.missing} />}
      {countedColumns.length > 0 && <CountedColumns columns={countedColumns} />}
      {saved?.match && selected !== remembered && (
        <Notice tone="warning" title="Changing boundaries removes the saved place matches." />
      )}
      {!sets && !listFailed && <Working label="Matching your places" />}
      {listFailed && (
        <Notice
          tone="danger"
          title={LIST_FAILED}
          actions={<Button onPress={retryList}>Try again</Button>}
        />
      )}
      {outcome && <OutcomeNotice outcome={outcome} onRetry={() => void choose(outcome.id)} />}
      {checks?.shown.map((issue) => (
        <CheckNotice
          key={issue.code}
          issue={issue}
          sets={sets ?? []}
          onUseSet={selectAndFocus}
          onMakeSymbolMap={
            onTypeChange &&
            (() => {
              // The symbol picker preselects by where the rows lie, not by the choropleth's pick.
              setPicked(undefined);
              onTypeChange('symbolMap');
            })
          }
          onSwap={swap}
          onGoToData={() => {
            onClose();
            navigate({ name: 'data' });
          }}
        />
      ))}
      {asking && (
        <PickerCoordinateFields
          columns={asking}
          value={columnsPicked}
          onChange={setColumnsPicked}
        />
      )}
      {chosen &&
        !fit &&
        !awaitingColumns &&
        (askingColumns || places.fieldsShown(chosen.id)) &&
        placeFields}
      <UploadedSetRow project={project} selected={!chosen} />
      <SearchField
        aria-label="Search geographies"
        value={query}
        onChange={setQuery}
        onSubmit={() => {
          if (shown.length === 1) selectAndFocus(shown[0].id);
        }}
      >
        <Input placeholder="Search geographies" className={SEARCH_CLASSES} />
      </SearchField>
      <GeographySetList
        sets={shown}
        selected={selected}
        pending={pending}
        counts={fit ? fit.inside : noPlace || awaitingColumns ? undefined : counts}
        rows={input.data.length}
        onSelect={select}
      />
      {onUpload && <UploadBoundariesRow onPress={onUpload} />}
      {changed && <output className="type-body block text-ink-2">{CHART_CHANGED}</output>}
    </Dialog>
  );
}
