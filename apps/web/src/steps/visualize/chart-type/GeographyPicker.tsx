/**
 * The geography picker: a modal dialog that lists the bundled sets with their source lines and
 * how many of the table's rows each matches, preselects the best one, names the place column it
 * found, shows the data checks for the selected set, and applies the choice through the caller.
 * Sets are ranked from their name tables (`loadNamesIndex`), never by loading boundaries.
 */
import { profileColumns } from '@openstudio/core/chart-types/assign';
import { type MapDataIssue, mapDataChecks } from '@openstudio/core/geography/data-checks';
import { matchRegions } from '@openstudio/core/geography/match';
import type { BundledGeographyId, FeatureIndex } from '@openstudio/core/geography/types';
import { columnInputSpec } from '@openstudio/core/operations/columns';
import type { StudioProject } from '@openstudio/core/project';
import { type JSX, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Input, ListBox, ListBoxItem, SearchField } from 'react-aria-components';
import type { BoundaryRun } from '../../../editor/commands/run-operation';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, classes, Dialog, Icon, Notice, Select, Working } from '../../../ui';

/** Props for {@link GeographyPicker}. */
export interface GeographyPickerProps {
  /** Whether the dialog is open. */
  isOpen: boolean;
  /** Called when the author closes the dialog with Escape, Cancel or the close button, or after a choice applies. */
  onClose: () => void;
  /** The chart the map is for: its rows rank the sets and feed the data checks. */
  project: StudioProject;
  /**
   * The set the map draws now, selected when the dialog opens instead of the best-matching one.
   * Set from Refine's Change; absent from the gallery tile.
   */
  current?: BundledGeographyId;
  /**
   * Applies the chosen set: the tile runs `chartType.choose` and Refine runs `map.setGeography`,
   * each through `runOperationWithBoundaries`. `columns` is the place column the author chose in
   * the dialog, when the picker found none. While it is pending the primary button shows the set
   * loading; `applied` and `dropped` close the dialog, `not-loaded` shows its sentence with Try
   * again, and `refused` shows its sentence.
   */
  onChosen: (id: BundledGeographyId, columns?: string[]) => Promise<BoundaryRun>;
}

/** One bundled set as the picker reads it: its name table's index and how its keys are built. */
interface PickerSet {
  id: BundledGeographyId;
  name: string;
  keyParts: 1 | 2;
  index: FeatureIndex;
}

/** How each set did against the table: the place column read and each set's matched rows. */
interface Ranking {
  placeColumn: string | undefined;
  matched: Partial<Record<BundledGeographyId, number>>;
  best: BundledGeographyId | undefined;
}

/** The dialog's title, which is also its accessible name. */
const TITLE = 'Choose a geography for the map';

/** What each set's names are and where its boundaries come from, as the picker's second line. */
const SET_LINES: Record<BundledGeographyId, string> = {
  'world-countries': 'Country names or codes. Source: Natural Earth',
  'us-states': 'State names, postal codes or Census codes. Source: US Census Bureau',
  'us-counties': 'Census codes, or county and state names. Source: US Census Bureau',
  'europe-countries': 'Country names or codes. Source: Natural Earth',
};

/** Shown when the sets' name tables would not load, so nothing can be ranked or chosen. */
const LIST_FAILED =
  'The list of geographies could not be loaded. Check the connection and try again.';

/** The checks that say the table has no place column for the chosen set, so no counts show. */
const NO_PLACE_CODES: readonly MapDataIssue['code'][] = ['no-place-column', 'places-in-headers'];

/** The data checks the picker draws; the rest belong to Refine's Match and Color sections. */
const PICKER_CHECKS: readonly MapDataIssue['code'][] = [
  'no-place-column',
  'other-geography',
  'places-in-headers',
];

const SEARCH_CLASSES =
  'type-body h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink ' +
  'placeholder:text-muted transition-chrome data-hovered:border-line-strong ' +
  'data-focus-visible:focus-ring [&::-webkit-search-cancel-button]:hidden';

const ROW_CLASSES =
  'grid cursor-pointer gap-0.5 px-2 py-2 text-ink-2 outline-none transition-chrome ' +
  'data-hovered:bg-panel data-selected:bg-panel data-selected:text-ink ' +
  'data-focus-visible:focus-ring-inset';

/**
 * Every bundled set with its names index, from the name tables alone. A set whose table fails to
 * load is left out of the ranking and the checks, and still listed, since its boundaries may load.
 */
async function loadPickerSets(): Promise<PickerSet[]> {
  const [{ loadNamesIndex }, { GEOGRAPHIES }] = await Promise.all([
    import('@openstudio/geography/names-index'),
    import('@openstudio/geography/catalog'),
  ]);
  const loaded = await Promise.allSettled(GEOGRAPHIES.map(({ id }) => loadNamesIndex(id)));
  return GEOGRAPHIES.flatMap(({ id, name, keyParts }, position) => {
    const result = loaded[position];
    if (result?.status === 'fulfilled') return [{ id, name, keyParts, index: result.value }];
    console.warn(`The ${name} names could not be loaded for the geography picker.`, result?.reason);
    return [];
  });
}

/** How many of `rows` name exactly one region of `index` through `column`. */
function matchedRows(rows: StudioProject['spec']['data'], column: string, index: FeatureIndex) {
  return matchRegions(rows, { columns: [column] }, index).keys.filter((key) => key !== null).length;
}

/**
 * Ranks the sets by the column and set pair that matches the most rows; that column is the place
 * column every count reads. With no row matched anywhere there is no place column and no best set.
 */
function rankSets(
  rows: StudioProject['spec']['data'],
  columns: readonly string[],
  sets: readonly PickerSet[],
): Ranking {
  let top = { column: undefined as string | undefined, matched: 0 };
  for (const column of columns)
    for (const set of sets) {
      const matched = matchedRows(rows, column, set.index);
      if (matched > top.matched) top = { column, matched };
    }
  const { column } = top;
  if (column === undefined) return { placeColumn: undefined, matched: {}, best: undefined };
  const matched = Object.fromEntries(
    sets.map((set) => [set.id, matchedRows(rows, column, set.index)]),
  );
  const best = sets.reduce((a, b) => ((matched[b.id] ?? 0) > (matched[a.id] ?? 0) ? b : a));
  return { placeColumn: column, matched, best: best.id };
}

/**
 * The checks the picker shows for `chosen`, and the reason the primary button is off when one
 * blocks. `no-place-column` is left out beside `other-geography`, which names the better set and
 * then blocks only when `chosen` matches no row.
 */
function pickerChecks(
  issues: readonly MapDataIssue[],
  chosen: PickerSet,
  matched: number | undefined,
): { shown: MapDataIssue[]; blocked: string | undefined } {
  const codes = new Set(issues.map(({ code }) => code));
  const shown = issues.filter(
    ({ code }) =>
      PICKER_CHECKS.includes(code) && !(code === 'no-place-column' && codes.has('other-geography')),
  );
  if (codes.has('places-in-headers')) return { shown, blocked: 'Stack the place columns first.' };
  if (codes.has('other-geography'))
    return { shown, blocked: matched ? undefined : `No place matches ${chosen.name}.` };
  if (codes.has('no-place-column')) return { shown, blocked: 'Choose the place column first.' };
  return { shown, blocked: undefined };
}

/**
 * The sets' name tables, loaded once per opening, with whether that failed and a way to try again.
 * A failure is logged here, once.
 */
function usePickerSets() {
  const [sets, setSets] = useState<PickerSet[] | undefined>();
  const [listFailed, setListFailed] = useState(false);
  const open = useRef(true);
  const retryList = useCallback(() => {
    setListFailed(false);
    loadPickerSets().then(
      (loaded) => open.current && setSets(loaded),
      (error: unknown) => {
        console.warn('The geography list could not be loaded.', error);
        if (open.current) setListFailed(true);
      },
    );
  }, []);
  useEffect(() => {
    open.current = true;
    retryList();
    return () => {
      open.current = false;
    };
  }, [retryList]);
  return { sets, listFailed, retryList };
}

/** A set's match count as its row shows it. */
const countLine = (matched: number, rows: number) =>
  matched === 0 ? 'None match' : `${matched} of ${rows} match`;

/**
 * The geography picker dialog, named "Choose a geography for the map". It mounts only while open,
 * so each opening starts from the ranking, and closing returns focus to what opened it.
 */
export function GeographyPicker(props: GeographyPickerProps): JSX.Element | null {
  return props.isOpen ? <PickerDialog {...props} /> : null;
}

/** What the last press came to, while the dialog shows it. */
type Outcome = { kind: 'not-loaded' | 'refused'; id: BundledGeographyId; message: string };

/** The open dialog: the ranked list, the checks for the selected set and the foot's buttons. */
function PickerDialog({ project, current, onChosen, onClose }: GeographyPickerProps): JSX.Element {
  const { navigate } = useEditor();
  const { sets, listFailed, retryList } = usePickerSets();
  const [picked, setPicked] = useState<BundledGeographyId | undefined>();
  const [placeColumn, setPlaceColumn] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<BundledGeographyId | undefined>();
  const [outcome, setOutcome] = useState<Outcome | undefined>();
  const input = useMemo(() => columnInputSpec(project), [project]);
  const fields = useMemo(
    () => Object.fromEntries(profileColumns(input).columns.map(({ field, type }) => [field, type])),
    [input],
  );
  const ranking = useMemo(
    () => sets && rankSets(input.data, Object.keys(fields), sets),
    [input, fields, sets],
  );
  const selected = picked ?? current ?? ranking?.best ?? (sets ? 'world-countries' : undefined);
  const chosen = sets?.find(({ id }) => id === selected);
  const issues = useMemo(() => {
    if (!chosen || !sets) return [];
    return mapDataChecks({
      rows: input.data,
      fields,
      kind: 'choropleth',
      geography: chosen,
      match: placeColumn === null ? undefined : { columns: [placeColumn] },
      others: sets.filter(({ id }) => id !== chosen.id),
    });
  }, [chosen, sets, input, fields, placeColumn]);
  const checks = chosen && pickerChecks(issues, chosen, ranking?.matched[chosen.id]);
  // With no place column for the chosen set, the counts read a column that is not one.
  const countedColumn = checks?.shown.some(({ code }) => NO_PLACE_CODES.includes(code))
    ? undefined
    : ranking?.placeColumn;
  const choose = async (id: BundledGeographyId) => {
    setPending(id);
    setOutcome(undefined);
    const run = await onChosen(id, placeColumn === null ? undefined : [placeColumn]);
    setPending(undefined);
    if (run.status === 'applied' || run.status === 'dropped') onClose();
    else setOutcome({ kind: run.status, id, message: run.message });
  };
  const select = (id: BundledGeographyId) => {
    if (pending) return;
    setPicked(id);
    setOutcome(undefined);
  };
  const name = chosen?.name;
  const reason = sets ? checks?.blocked : undefined;
  return (
    <Dialog
      title={TITLE}
      isOpen
      onOpenChange={(open) => !open && onClose()}
      actions={
        <>
          {reason && <p className="type-caption mr-auto self-center text-muted">{reason}</p>}
          <Button onPress={onClose}>Cancel</Button>
          <Button
            variant="primary"
            isDisabled={!chosen || reason !== undefined || pending !== undefined}
            onPress={() => chosen && void choose(chosen.id)}
          >
            {pending ? `Loading ${name}` : `Use ${name ?? 'a geography'}`}
          </Button>
        </>
      }
    >
      {countedColumn && (
        <p>
          Counts are places matched from your{' '}
          <strong className="font-semibold text-ink">{countedColumn}</strong> column.
        </p>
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
          columns={Object.keys(fields)}
          sets={sets ?? []}
          placeColumn={placeColumn}
          onPlaceColumn={setPlaceColumn}
          onUseSet={select}
          onGoToData={() => {
            onClose();
            navigate({ name: 'data' });
          }}
        />
      ))}
      <SearchField aria-label="Search geographies" value={query} onChange={setQuery}>
        <Input placeholder="Search geographies" className={SEARCH_CLASSES} />
      </SearchField>
      <SetList
        sets={sets}
        query={query}
        selected={selected}
        pending={pending}
        counts={countedColumn ? ranking?.matched : undefined}
        rows={input.data.length}
        onSelect={select}
      />
    </Dialog>
  );
}

/** The four sets as a single-choice list, narrowed by the search text. */
function SetList({
  sets,
  query,
  selected,
  pending,
  counts,
  rows,
  onSelect,
}: {
  sets: PickerSet[] | undefined;
  query: string;
  selected: BundledGeographyId | undefined;
  pending: BundledGeographyId | undefined;
  counts: Ranking['matched'] | undefined;
  rows: number;
  onSelect: (id: BundledGeographyId) => void;
}) {
  const needle = query.trim().toLowerCase();
  const shown = (sets ?? []).filter(({ name }) => name.toLowerCase().includes(needle));
  return (
    <ListBox
      aria-label="Geographies"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={selected ? [selected] : []}
      onSelectionChange={(keys) => {
        const [key] = keys === 'all' ? [] : [...keys];
        if (key !== undefined) onSelect(key as BundledGeographyId);
      }}
      className="-mx-2 grid border-y border-line py-1 outline-none"
      renderEmptyState={() => (
        <p className="type-body px-2 py-2 text-muted">{sets ? 'No geography matches.' : ''}</p>
      )}
    >
      {shown.map((set) => {
        const matched = counts?.[set.id];
        return (
          <ListBoxItem key={set.id} id={set.id} textValue={set.name} className={ROW_CLASSES}>
            {({ isSelected }) => (
              <>
                <span className="flex items-center gap-2">
                  <span className={isSelected ? 'type-body-strong' : 'type-body'}>{set.name}</span>
                  <span
                    className={classes(
                      'type-caption ml-auto flex items-center gap-1',
                      matched ? 'text-ink' : 'text-muted',
                    )}
                  >
                    {pending === set.id ? (
                      <Working label="Loading" live={false} />
                    ) : (
                      <>
                        {isSelected && <Icon name="check" />}
                        {matched !== undefined && countLine(matched, rows)}
                      </>
                    )}
                  </span>
                </span>
                <span className="type-caption text-muted">{SET_LINES[set.id]}</span>
              </>
            )}
          </ListBoxItem>
        );
      })}
    </ListBox>
  );
}

/** A refusal or a failed load from the last press, with Try again for a load. */
function OutcomeNotice({ outcome, onRetry }: { outcome: Outcome; onRetry: () => void }) {
  if (outcome.kind === 'refused') return <Notice tone="danger" title={outcome.message} />;
  return (
    <Notice
      tone="danger"
      title={outcome.message}
      actions={<Button onPress={onRetry}>Try again</Button>}
    >
      The chart has not changed.
    </Notice>
  );
}

/** One data check with its fix: a place column select, the better set, or a trip to Data. */
function CheckNotice({
  issue,
  columns,
  sets,
  placeColumn,
  onPlaceColumn,
  onUseSet,
  onGoToData,
}: {
  issue: MapDataIssue;
  columns: string[];
  sets: readonly PickerSet[];
  placeColumn: string | null;
  onPlaceColumn: (column: string) => void;
  onUseSet: (id: BundledGeographyId) => void;
  onGoToData: () => void;
}) {
  const betterId = issue.fixes.find(({ kind }) => kind === 'change-geography')?.geography;
  const better = sets.find(({ id }) => id === betterId);
  const fix =
    issue.code === 'no-place-column' ? (
      <span className="flex w-full items-center gap-2">
        <span className="type-label shrink-0 text-ink-2">Places are in</span>
        <span className="w-48">
          <Select
            label="Places are in"
            placeholder="Choose a column"
            options={columns.map((column) => ({ value: column, label: column }))}
            value={placeColumn}
            onChange={onPlaceColumn}
          />
        </span>
      </span>
    ) : issue.code === 'other-geography' && better ? (
      <Button onPress={() => onUseSet(better.id)}>Use {better.name}</Button>
    ) : (
      <Button onPress={onGoToData}>Stack the place columns in Data</Button>
    );
  return <Notice tone="warning" title={issue.message} actions={fix} />;
}
