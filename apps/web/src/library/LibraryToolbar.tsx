/** Library query controls for the active place. */

import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { useMemo, useState } from 'react';
import { Button, Icon, Popover, RadioGroup, Segmented, TextField } from '../ui';
import { FilterTokens, filterNames, filterTokens, withoutFilters } from './FilterTokens';
import { LibraryFilters } from './LibraryFilters';
import { type LibraryPlace, type LibraryQuery, type LibrarySort, queryLibrary } from './query';
import { readView, savedSorts } from './view-preferences';

export interface ToolbarProps {
  query: LibraryQuery;
  onChange: (query: LibraryQuery) => void;
  charts: readonly ChartMeta[];
  projects: readonly LibraryProject[];
  count: string;
  grid: boolean;
  onGrid: (value: boolean) => void;
}

const SORT_LABELS: Record<LibrarySort, string> = {
  edited: 'Last edited',
  created: 'Created',
  title: 'Title',
  best: 'Best match',
  deleted: 'Recently deleted',
};

/** The search field's hint: it names the place when the place narrows the search. */
function placeholder(place: LibraryPlace, projects: readonly LibraryProject[]): string {
  if (place === 'trash') return 'Search in Trash';
  if (place === 'examples') return 'Search in Examples';
  if (typeof place === 'object')
    return `Search in ${projects.find((p) => p.id === place.projectId)?.name ?? 'this project'}`;
  return 'Search titles, notes, sources and columns';
}

/** The sort the list is in: an explicit choice where it applies, else the view's default. */
function shownSort(query: LibraryQuery, searching: boolean): LibrarySort {
  const { sort, place } = query;
  const applies =
    sort === 'best' ? searching : sort === 'deleted' ? place === 'trash' : sort !== undefined;
  if (sort && applies) return sort;
  return place === 'trash' ? 'deleted' : searching ? 'best' : 'edited';
}

function SortMenu({
  query,
  searching,
  onChange,
}: Pick<ToolbarProps, 'query' | 'onChange'> & { searching: boolean }) {
  const [open, setOpen] = useState(false);
  const current = shownSort(query, searching);
  const choices: LibrarySort[] = [
    ...(searching ? (['best'] as const) : []),
    ...savedSorts(query.place),
  ];
  return (
    <Popover
      label="Sort"
      isOpen={open}
      onOpenChange={setOpen}
      trigger={
        <Button>
          Sort: {SORT_LABELS[current]}
          <Icon name="caret-down" />
        </Button>
      }
    >
      <RadioGroup
        label="Sort by"
        options={choices.map((value) => ({ value, label: SORT_LABELS[value] }))}
        value={current}
        onChange={(sort) => {
          onChange({ ...query, sort });
          setOpen(false);
        }}
      />
    </Popover>
  );
}

/** Search, filters, count, sort and the List or Grid choice, over the tokens of the filters in force. */
export function LibraryToolbar({
  query,
  onChange,
  charts,
  projects,
  count,
  grid,
  onGrid,
}: ToolbarProps) {
  const { place, memberId, includeArchived } = query;
  const searching = Boolean(query.search?.trim());
  const scope = useMemo(
    () =>
      queryLibrary(charts, projects, { place, memberId, includeArchived, now: query.now }).map(
        (row) => row.chart,
      ),
    [charts, projects, place, memberId, includeArchived, query.now],
  );
  const names = filterNames(projects);
  const tokens = filterTokens(query, names);
  const search = (text: string) => {
    const typing = text.trim() !== '';
    // A search starts in Best match and gives the saved sort back when it ends.
    const sort = typing === searching ? query.sort : typing ? undefined : readView(place).sort;
    onChange({ ...query, search: text, sort });
  };
  return (
    <>
      <div
        role="toolbar"
        aria-label="Find charts"
        className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-line-strong pb-2 max-xl:gap-1 max-xl:[&_button]:gap-1 max-xl:[&_button]:px-2"
      >
        <div className="min-w-32 max-w-80 flex-1 [&_input]:text-ellipsis">
          <TextField
            label="Search charts"
            placeholder={placeholder(place, projects)}
            value={query.search ?? ''}
            onChange={search}
          />
        </div>
        <LibraryFilters
          query={query}
          onChange={onChange}
          scope={scope}
          projects={projects}
          names={names}
        />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="type-label whitespace-nowrap text-muted">{count}</span>
          <SortMenu query={query} searching={searching} onChange={onChange} />
          <Segmented
            label="View"
            options={[
              { value: 'list', label: 'List', icon: 'rows' },
              { value: 'grid', label: 'Grid', icon: 'squares-four' },
            ]}
            value={grid ? 'grid' : 'list'}
            onChange={(value) => onGrid(value === 'grid')}
          />
        </div>
      </div>
      <FilterTokens
        tokens={tokens}
        onRemove={onChange}
        onClear={() => onChange(withoutFilters(query))}
      />
    </>
  );
}
