/** Coordinates the active query, shared selection and the visible rows. */

import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { useEffect, useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import { type RecentLibraryAddition, workingName } from '../charts/library-actions';
import { Checkbox, Icon } from '../ui';
import { ChartRow, LIVE_TRACKS, TRASH_TRACKS } from './ChartRow';
import { ChartWindow } from './ChartWindow';
import { LibraryEmpty } from './LibraryEmpty';
import { LibraryToolbar } from './LibraryToolbar';
import { countLine } from './library-list';
import { usePublicationContext } from './publication/PublicationContext';
import { changeKey, publicationLabel } from './publication/publication-state';
import {
  effectiveSort,
  type LibraryPlace,
  type LibraryQuery,
  type LibrarySort,
  queryLibrary,
} from './query';
import { SelectionBar } from './SelectionBar';
import type { useBatch } from './useBatch';
import { useChartSelection } from './useChartSelection';
import type { useLibraryActions } from './useLibraryActions';
import type { ProjectActions } from './useProjectActions';
import { readView, saveView } from './view-preferences';

interface Props {
  place: LibraryPlace;
  memberId?: string;
  charts: ChartMeta[];
  projects: LibraryProject[];
  current?: LibraryProject;
  title: string;
  recent: RecentLibraryAddition | null;
  onlyRecent: boolean;
  clearRecent: () => void;
  shortIds: ReadonlyMap<string, string>;
  actions: ReturnType<typeof useLibraryActions>;
  batch: ReturnType<typeof useBatch>;
  controls: ProjectActions;
  canPurge: boolean;
  download: (charts: readonly ChartMeta[]) => void;
  drag: (charts: ChartMeta[]) => void;
  initialSearch: string;
  onEverywhere: (q: string) => void;
}

function Headings({
  trash,
  grid,
  selection,
  query,
  update,
  size,
}: {
  trash: boolean;
  grid: boolean;
  selection: ReturnType<typeof useChartSelection>;
  query: LibraryQuery;
  update: (next: LibraryQuery) => void;
  size: number;
}) {
  const all = selection.selected.length === size;
  const current = effectiveSort(query);
  function heading(sort: LibrarySort, label: string) {
    const active = current === sort;
    const descending = (sort === 'edited' || sort === 'deleted') !== Boolean(query.reverse);
    const direction = descending ? 'descending' : 'ascending';
    return (
      <button
        type="button"
        aria-label={active ? `Sort by ${label}, ${direction}` : `Sort by ${label}`}
        className="flex min-h-control cursor-pointer items-center gap-1 text-left hover:text-ink hover:underline focus-visible:focus-ring"
        onClick={() => update({ ...query, sort, reverse: active && !query.reverse })}
      >
        {label}
        {active && (
          <span className={descending ? undefined : 'rotate-180'}>
            <Icon name="caret-down" />
          </span>
        )}
      </button>
    );
  }
  return (
    <div
      className={`type-label mt-3 grid shrink-0 items-center gap-3 border-b border-line-strong text-ink-2 ${grid ? 'grid-cols-[20px_1fr]' : trash ? TRASH_TRACKS : LIVE_TRACKS}`}
    >
      <div className="grid place-items-center">
        <Checkbox
          hideLabel
          label="Select all charts"
          value={all}
          isIndeterminate={!all && selection.selected.length > 0}
          onChange={(checked) => (checked ? selection.selectAll() : selection.clear())}
        />
      </div>
      {grid ? (
        <span>Select all</span>
      ) : (
        <>
          <span />
          {heading('title', 'Title')}
          {heading('project', trash ? 'Was in' : 'Project')}
          {trash ? (
            heading('deleted', 'Deleted and time left')
          ) : (
            <>
              {heading('status', 'Status')}
              {heading('edited', 'Last edited')}
            </>
          )}
        </>
      )}
    </div>
  );
}

function useQuery({ place, memberId, initialSearch, charts, projects, onlyRecent, recent }: Props) {
  const { store } = useChartStore();
  const publications = usePublicationContext();
  const [prefs, setPrefs] = useState(() => readView(place));
  const [criteria, setCriteria] = useState<LibraryQuery>({
    place,
    now: Date.now(),
    sort: initialSearch ? undefined : prefs.sort,
    reverse: initialSearch ? undefined : prefs.reverse,
    search: initialSearch,
  });
  const query = { ...criteria, now: Date.now(), memberId };
  const scope = queryLibrary(charts, projects, {
    place,
    memberId,
    now: query.now,
    includeArchived: query.includeArchived,
  });
  const rows = queryLibrary(charts, projects, query, {
    title: (chart) => workingName(store, chart.id, chart.title),
    publication: (chart) => {
      if (!publications) return 'Draft';
      if (publications.listing.kind !== 'ready') return 'Status unknown';
      const summary = publications.listing.live.get(chart.id);
      if (!summary) return 'Draft';
      const key = changeKey(chart.id, chart.revision, summary.version);
      return publicationLabel(summary, publications.checks.get(key) ?? 'checking');
    },
  });
  const matches = onlyRecent ? rows.filter((row) => recent?.ids.includes(row.chart.id)) : rows;
  const update = (next: LibraryQuery, grid = prefs.grid) => {
    const searching = Boolean(next.search?.trim());
    const { sort, reverse } = searching ? prefs : next;
    if (grid !== prefs.grid || sort !== prefs.sort || reverse !== prefs.reverse) {
      saveView(place, { grid, sort, reverse });
      setPrefs({ grid, sort, reverse });
    }
    setCriteria(next);
  };
  const count =
    scope.length === matches.length
      ? countLine(matches.map((row) => row.chart))
      : `${matches.length} of ${scope.length} charts`;
  return { query, update, matches, count, grid: prefs.grid, scope };
}

/** Keeps filtering stable across writes. A new place remounts the controls with its own preferences. */
export function ChartList(props: Props) {
  const { store } = useChartStore();
  const {
    charts,
    place,
    projects,
    title,
    current,
    recent,
    shortIds,
    actions,
    batch,
    controls,
    download,
    drag,
  } = props;
  const { query, update, matches, count, grid, scope } = useQuery(props);
  const selection = useChartSelection(matches);
  const { selected, clear } = selection;
  useEffect(() => {
    if (batch.notice) clear();
  }, [batch.notice, clear]);
  const trash = place === 'trash';
  const names = new Map(projects.map((p) => [p.id, p.name]));
  names.set(EXAMPLES_ID, 'Examples');
  const purge = props.canPurge
    ? (rows: readonly ChartMeta[]) => batch.setConfirmation(rows)
    : undefined;
  const reset = () => {
    update({ place, now: Date.now() });
    props.clearRecent();
  };
  const filters = JSON.stringify({ ...query, now: undefined, grid, onlyRecent: props.onlyRecent });
  if (current && !scope.length)
    return (
      <div className="border-t border-line-strong">
        <LibraryEmpty
          title={title}
          query={query}
          filtered={false}
          archived={current.archived}
          clear={reset}
          everywhere={reset}
          moveHere={controls.moveHere}
        />
      </div>
    );
  return (
    <div className="flex min-h-64 flex-1 flex-col">
      {selected.length ? (
        <SelectionBar
          busy={batch.pending}
          selected={selected}
          trash={trash}
          onClear={clear}
          onDownload={() => download(selected)}
          onMove={() => controls.move(selected)}
          onDelete={() => void batch.act(selected, { kind: 'delete' }).then(clear)}
          onRestore={() => void batch.act(selected, { kind: 'restore' }).then(clear)}
          onPurge={purge ? () => purge(selected) : undefined}
        />
      ) : (
        <LibraryToolbar
          query={query}
          onChange={(next) => {
            clear();
            update(next);
          }}
          charts={charts}
          projects={projects}
          count={count}
          grid={grid}
          onGrid={(value) => update(query, value)}
        />
      )}
      {matches.length ? (
        <>
          <Headings
            query={query}
            update={update}
            trash={trash}
            grid={grid}
            selection={selection}
            size={matches.length}
          />
          {grid && <div className="h-4 shrink-0" />}
          <ChartWindow
            rows={matches}
            grid={grid}
            resetKey={filters}
            renderRow={({ chart, match }, index) => (
              <ChartRow
                busy={batch.pending}
                key={chart.id}
                displayTitle={workingName(store, chart.id, chart.title)}
                chart={chart}
                match={match}
                index={index}
                size={matches.length}
                selection={selection}
                grid={grid}
                name={
                  chart.projectId ? (names.get(chart.projectId) ?? 'Unknown project') : undefined
                }
                actions={actions}
                shortId={shortIds.get(chart.id)}
                recent={recent?.ids.includes(chart.id) ? recent.kind : undefined}
                onDrag={drag}
                onMove={controls.move}
                onRestore={(item) => void batch.act([item], { kind: 'restore' })}
                onPurge={purge}
              />
            )}
          />
        </>
      ) : (
        <LibraryEmpty
          title={title}
          query={query}
          filtered={scope.length > 0 || Boolean(query.search)}
          clear={reset}
          moveHere={controls.moveHere}
          everywhere={() =>
            current
              ? props.onEverywhere(query.search ?? '')
              : update({ ...query, includeArchived: true })
          }
        />
      )}
    </div>
  );
}
