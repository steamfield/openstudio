/**
 * The geography picker: a modal dialog that lists the bundled sets with their source lines and
 * how many of the table's rows each matches, preselects the best one, names the place column it
 * found, shows the data checks for the selected set, and applies the choice through the caller.
 * Ranking and the checks' rules live in `geography-ranking.ts`, the list in `GeographySetList`.
 */
import { profileColumns } from '@openstudio/core/chart-types/assign';
import { mapDataChecks } from '@openstudio/core/geography/data-checks';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { columnInputSpec } from '@openstudio/core/operations/columns';
import type { StudioProject } from '@openstudio/core/project';
import { type JSX, useEffect, useMemo, useRef, useState } from 'react';
import { Input, SearchField } from 'react-aria-components';
import type { BoundaryRun } from '../../../editor/commands/run-operation';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Dialog, Notice, Working } from '../../../ui';
import { GeographySetList } from './GeographySetList';
import { CheckNotice, type Outcome, OutcomeNotice } from './geography-picker-notices';
import { NO_PLACE_CODES, pickerChecks, rankSets } from './geography-ranking';
import { usePickerSets } from './use-picker-sets';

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
   * the dialog, when the picker found none. `signal` aborts when the dialog closes before the
   * press settles, so the press is dropped. While it is pending the primary button shows the set
   * loading; `applied` and `dropped` close the dialog, `not-loaded` shows its sentence with Try
   * again, and `refused` shows its sentence.
   */
  onChosen: (
    id: BundledGeographyId,
    columns?: string[],
    signal?: AbortSignal,
  ) => Promise<BoundaryRun>;
}

/** The dialog's title, which is also its accessible name. */
const TITLE = 'Choose a geography for the map';

/** Shown when the sets' name tables would not load, so nothing can be ranked or chosen. */
const LIST_FAILED =
  'The list of geographies could not be loaded. Check the connection and try again.';

const SEARCH_CLASSES =
  'type-body h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink ' +
  'placeholder:text-muted transition-chrome data-hovered:border-line-strong ' +
  'data-focus-visible:focus-ring [&::-webkit-search-cancel-button]:hidden';

/**
 * The geography picker dialog, named "Choose a geography for the map". It mounts only while open,
 * so each opening starts from the ranking, and closing returns focus to what opened it.
 */
export function GeographyPicker(props: GeographyPickerProps): JSX.Element | null {
  return props.isOpen ? <PickerDialog {...props} /> : null;
}

/** The open dialog: the ranked list, the checks for the selected set and the foot's buttons. */
function PickerDialog({ project, current, onChosen, onClose }: GeographyPickerProps): JSX.Element {
  const { navigate } = useEditor();
  const { sets, listFailed, retryList } = usePickerSets();
  const [picked, setPicked] = useState<BundledGeographyId | undefined>();
  const [placeColumn, setPlaceColumn] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<BundledGeographyId | undefined>();
  const [outcome, setOutcome] = useState<Outcome | undefined>();
  const press = useRef<AbortController | undefined>(undefined);
  // Closing the dialog in any way while a press waits forgets that press.
  useEffect(() => () => press.current?.abort(), []);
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
    const controller = new AbortController();
    press.current = controller;
    setPending(id);
    setOutcome(undefined);
    const columns = placeColumn === null ? undefined : [placeColumn];
    const run = await onChosen(id, columns, controller.signal);
    if (controller.signal.aborted) return;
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
      <GeographySetList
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
