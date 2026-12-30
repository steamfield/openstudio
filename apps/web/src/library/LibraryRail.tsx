/** Pinned places and storage, with a separately scrollable list of projects. */
import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { type ReactNode, useState } from 'react';
import { formatAppRoute } from '../app/routes';
import { Button, Skeleton } from '../ui';
import { SearchInput } from '../ui/SearchInput';
import type { LibraryPlace } from './query';

interface RailProps {
  state: 'loading' | 'unavailable' | 'ready';
  waitingForMember: boolean;
  charts: readonly ChartMeta[];
  projects: readonly LibraryProject[];
  place: LibraryPlace;
  memberId?: string;
  footer: ReactNode;
  onCreate: () => void;
  dragged: readonly ChartMeta[];
  onDrop: (id: string) => void;
}

function tally({ charts, projects, memberId }: RailProps) {
  const archived = new Set(projects.filter((p) => p.archived).map((p) => p.id));
  const counts = new Map<string, number>();
  let all = 0,
    mine = 0,
    trash = 0;
  for (const c of charts) {
    if (c.deletedAt !== undefined) {
      trash++;
      continue;
    }
    if (c.projectId) counts.set(c.projectId, (counts.get(c.projectId) ?? 0) + 1);
    if (c.projectId === EXAMPLES_ID || archived.has(c.projectId ?? '')) continue;
    all++;
    if (memberId && c.createdBy?.id === memberId) mine++;
  }
  return { all, mine, trash, counts };
}

/** The URL carries the selected place so browser navigation works across projects. */
export function placeHref(place: LibraryPlace) {
  return formatAppRoute({ name: 'library', place: place === 'all' ? undefined : place });
}

function PlaceLink({
  to,
  active,
  name,
  count,
}: {
  to: LibraryPlace;
  active: LibraryPlace;
  name: string;
  count?: number;
}) {
  const href = placeHref(to);
  const current = href === placeHref(active);
  return (
    <a
      href={href}
      aria-current={current ? 'page' : undefined}
      className={`flex min-h-control items-center justify-between gap-2 px-4 py-1 text-ink hover:bg-panel focus-visible:focus-ring ${current ? 'type-body-strong bg-panel' : 'type-body'}`}
    >
      <span title={name} className="truncate">
        {name}
      </span>
      <span className="type-caption shrink-0 text-muted tabular-nums" aria-hidden="true">
        {count}
      </span>
    </a>
  );
}

function ProjectLink({
  project,
  count,
  rail,
}: {
  project: LibraryProject;
  count?: number;
  rail: RailProps;
}) {
  const [over, setOver] = useState(false);
  if (over && !rail.dragged.length) setOver(false);
  const valid = rail.dragged.length > 0 && !project.archived;
  const target = over && valid;
  return (
    <fieldset
      aria-label={project.name}
      className={
        target
          ? 'relative min-w-0 bg-panel after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-accent'
          : 'min-w-0'
      }
      onDragOver={(event) => {
        if (!valid) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (
          !(
            event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)
          )
        )
          setOver(false);
      }}
      onDrop={(event) => {
        if (!valid) return;
        event.preventDefault();
        setOver(false);
        rail.onDrop(project.id);
      }}
    >
      <PlaceLink
        to={{ projectId: project.id }}
        active={rail.place}
        name={project.name}
        count={count}
      />
      {target && (
        <div className="type-body pointer-events-none fixed bottom-5 left-1/2 z-10 max-w-96 -translate-x-1/2 truncate border border-line-strong bg-canvas px-3 py-2 text-ink">
          Move {rail.dragged.length === 1 ? '1 chart' : `${rail.dragged.length} charts`} to{' '}
          {project.name}
        </div>
      )}
    </fieldset>
  );
}

/** Projects remain alphabetical even while charts are being dragged. */
export function LibraryRail(props: RailProps) {
  const { projects, place, memberId, footer, onCreate } = props;
  const countsAvailable = props.state === 'ready';
  const { all, mine, trash, counts } = tally(props);
  const [expanded, setExpanded] = useState<boolean>();
  const [search, setSearch] = useState('');
  const filter = projects.length > 15;
  const needle = filter ? search.trim().toLowerCase() : '';
  const visible = projects.filter((p) => p.name.toLowerCase().includes(needle));
  const archived = visible.filter((p) => p.archived);
  const active = visible.filter((p) => !p.archived);
  const renderProject = (project: LibraryProject) => (
    <ProjectLink
      key={project.id}
      project={project}
      count={countsAvailable ? (counts.get(project.id) ?? 0) : undefined}
      rail={props}
    />
  );
  const showArchived =
    expanded ??
    (Boolean(needle) ||
      archived.some((p) => typeof place === 'object' && p.id === place.projectId));
  const examples = counts.get(EXAMPLES_ID) ?? 0;
  return (
    <nav
      aria-label="Library"
      className="flex h-full min-h-0 min-w-0 flex-col border-r border-line-strong pt-4"
    >
      <PlaceLink
        to="all"
        name="All charts"
        active={place}
        count={countsAvailable ? all : undefined}
      />
      {memberId && (
        <PlaceLink
          to="mine"
          name="Created by me"
          active={place}
          count={countsAvailable ? mine : undefined}
        />
      )}
      <div className="mt-4 flex items-center justify-between gap-2 pr-2 pl-4">
        <h2 className="type-label text-ink">Projects</h2>
        <Button variant="ghost" onPress={onCreate}>
          New project
        </Button>
      </div>
      {filter && (
        <div className="mx-4 my-2">
          <SearchInput
            label="Filter projects"
            placeholder="Filter projects"
            value={search}
            onChange={setSearch}
          />
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {props.state === 'loading' && (
          <div className="grid gap-4 px-4 py-2">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        )}
        {countsAvailable && !projects.length && (
          <p className="type-caption px-4 py-1 text-muted">
            A project holds the charts for one story.
          </p>
        )}
        {active.map(renderProject)}
        {needle && !visible.length && (
          <p className="type-caption px-4 py-2 text-muted">No projects match.</p>
        )}
        {archived.length > 0 && (
          <>
            <button
              type="button"
              aria-expanded={showArchived}
              className="type-body flex min-h-control w-full cursor-pointer items-center justify-between gap-2 px-4 text-muted hover:bg-panel focus-visible:focus-ring"
              onClick={() => setExpanded(!showArchived)}
            >
              Archived projects<span className="type-caption tabular-nums">{archived.length}</span>
            </button>
            {showArchived && archived.map(renderProject)}
          </>
        )}
      </div>
      <div className="border-y border-line py-2">
        <PlaceLink
          to="examples"
          active={place}
          count={countsAvailable && !props.waitingForMember ? examples : undefined}
          name="Examples"
        />
        <PlaceLink
          to="trash"
          name="Trash"
          active={place}
          count={countsAvailable ? trash : undefined}
        />
      </div>
      {footer}
    </nav>
  );
}
