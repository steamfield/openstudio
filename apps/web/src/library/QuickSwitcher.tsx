/** A workspace-wide jump menu. Its chart metadata is read only while the dialog is open. */
import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useAccount } from '../accounts/use-account';
import { type AppRoute, formatAppRoute } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import { Dialog, Loading, Notice, useLoadingTransition } from '../ui';
import { ChartThumb } from './ChartThumb';
import { editedLabel, libraryChartHash } from './library-list';
import { visibleCharts } from './library-place';
import { queryLibrary } from './query';

const ShowSwitcher = createContext<() => void>(() => {});

/** The library's pointer shortcut for the same command as Cmd or Ctrl K. */
export function FindChart() {
  const show = useContext(ShowSwitcher);
  return (
    <button
      type="button"
      onClick={show}
      aria-keyshortcuts="Meta+k Control+k"
      className="type-body flex h-control w-64 max-w-full cursor-pointer items-center justify-between gap-3 rounded-xs border border-line-control px-2 text-muted hover:border-line-strong focus-visible:focus-ring"
    >
      Find a chart or project
      <kbd className="type-data border border-line px-1">
        {navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K'}
      </kbd>
    </button>
  );
}

/** Installs the shortcut in both the library and editor. */
export function QuickSwitcher({ route, children }: { route: AppRoute; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (
        event.key.toLowerCase() !== 'k' ||
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey
      )
        return;
      if (document.querySelector('[role=dialog]')) return;
      event.preventDefault();
      setOpen(true);
    }
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  return (
    <ShowSwitcher.Provider value={() => setOpen(true)}>
      {children}
      {open && <FindDialog route={route} close={() => setOpen(false)} />}
    </ShowSwitcher.Provider>
  );
}

interface Index {
  charts: ChartMeta[];
  projects: LibraryProject[];
}

interface Option {
  name: string;
  detail: string;
  href: string;
  chart?: ChartMeta;
  group: 'Projects' | 'Charts' | 'Actions';
}

function choices({ charts, projects }: Index, route: AppRoute, term: string): Option[] {
  const phrase = term.trim().toLowerCase();
  const projectId =
    route.name === 'library' && typeof route.place === 'object'
      ? route.place.projectId
      : route.name === 'chart'
        ? charts.find((c) => c.id === route.id)?.projectId
        : undefined;
  const names = new Map(
    projects.map((project) => [project.id, project.name + (project.archived ? ' (archived)' : '')]),
  );
  const matches = projects.filter((p) => p.name.toLowerCase().includes(phrase));
  const relevant = phrase
    ? matches.find((p) => !p.archived)
    : projects.find((p) => p.id === projectId && !p.archived);
  const groups: Option[] = matches.slice(0, phrase ? 12 : 3).map((p) => {
    const count = charts.filter((c) => c.projectId === p.id).length;
    return {
      group: 'Projects',
      name: p.name,
      detail: [p.archived ? 'Archived' : '', count === 1 ? '1 chart' : `${count} charts`]
        .filter(Boolean)
        .join(' · '),
      href: formatAppRoute({ name: 'library', place: { projectId: p.id } }),
    };
  });
  const now = Date.now();
  const rows = queryLibrary(charts, projects, {
    place: 'all',
    includeArchived: true,
    search: term,
    now,
  });
  const examples = queryLibrary(charts, projects, { place: 'examples', search: term, now });
  // Only charts that can open in the editor have jump targets. Other rows support recovery from the list.
  const links: Option[] = [...rows, ...examples]
    .filter((row) => row.chart.status === 'ok')
    .slice(0, phrase ? 30 : 6)
    .map(({ chart, match }) => ({
      group: 'Charts',
      chart,
      name: chart.title,
      href: libraryChartHash(chart),
      detail: [
        chart.typeLabel,
        chart.projectId && names.get(chart.projectId),
        match && match.field !== 'Title'
          ? `${match.field} matches “${match.text}”`
          : editedLabel(chart.updatedAt, now),
      ]
        .filter(Boolean)
        .join(' · '),
    }));
  const actions: Option[] = [{ group: 'Actions', name: 'New chart', detail: '', href: '#/new' }];
  if (relevant)
    actions.unshift({
      group: 'Actions',
      name: `New chart in ${relevant.name}`,
      detail: '',
      href: formatAppRoute({ name: 'new', projectId: relevant.id }),
    });
  return [
    ...groups,
    ...links,
    ...actions.filter(({ name }) => name.toLowerCase().includes(phrase)),
  ];
}

function FindDialog({ route, close }: { route: AppRoute; close: () => void }) {
  const { store, location } = useChartStore();
  const account = useAccount();
  const me = account.status === 'ready' ? account.me : undefined;
  const [index, setIndex] = useState<Index>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void Promise.all([store.list(), store.projects.list()]).then(
      ([charts, projects]) => {
        if (active) setIndex({ charts, projects });
      },
      (error: unknown) => {
        console.error('Could not search this library.', error);
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [store]);
  return (
    <Dialog
      title="Find a chart or project"
      isOpen
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      {failed ? (
        <Notice tone="danger" title="Could not search this library. Close and try again." />
      ) : (
        <QuickResults
          index={
            index && {
              ...index,
              charts: visibleCharts(index.charts, location.kind === 'server', me),
            }
          }
          route={route}
          close={close}
        />
      )}
    </Dialog>
  );
}

function QuickResults({
  index,
  route,
  close,
}: {
  index?: Index;
  route: AppRoute;
  close: () => void;
}) {
  const [term, setTerm] = useState('');
  const [active, setActive] = useState(0);
  const opening = useLoadingTransition(!index);
  const items = index && !opening.visible ? choices(index, route, term) : [];
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const id = `${listId}-${active}`;
  const result = items[active];
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    if (result) document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
  }, [id, result]);
  function go(href: string, separate = false) {
    close();
    if (separate) window.open(href, '_blank', 'noopener,noreferrer');
    else location.hash = href;
  }
  return (
    <>
      <input
        ref={input}
        role="combobox"
        aria-label="Search all charts and projects"
        aria-controls={listId}
        aria-expanded="true"
        aria-activedescendant={result ? id : undefined}
        className="type-body h-control min-w-0 rounded-xs border border-line-control px-2 text-ink hover:border-line-strong focus-visible:focus-ring"
        value={term}
        onChange={(event) => {
          setTerm(event.currentTarget.value);
          setActive(0);
        }}
        placeholder="Search all charts and projects"
        onKeyDown={(event) => {
          if (!items.length || event.nativeEvent.isComposing) return;
          if (event.key === 'Enter' && result) go(result.href, event.metaKey || event.ctrlKey);
          else if (event.key === 'ArrowDown') setActive((active + 1) % items.length);
          else if (event.key === 'ArrowUp') setActive((active - 1 + items.length) % items.length);
          else return;
          event.preventDefault();
        }}
      />
      {opening.visible && (
        <Loading label="Searching charts and projects" layout="list" transition={opening.props} />
      )}
      <div
        id={listId}
        role="listbox"
        aria-label="Charts and projects"
        className="max-h-96 overflow-auto"
      >
        {(['Projects', 'Charts', 'Actions'] as const).map(
          (group) =>
            items.some((item) => item.group === group) && (
              <fieldset key={group} className="min-w-0" aria-label={group}>
                <p className="type-label border-b border-line px-2 py-1 text-muted">{group}</p>
                {items.map(
                  (item, i) =>
                    item.group === group && (
                      <div
                        key={item.href}
                        role="option"
                        tabIndex={-1}
                        aria-selected={i === active}
                        id={`${listId}-${i}`}
                        onClick={(event) => go(item.href, event.metaKey || event.ctrlKey)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') go(item.href);
                        }}
                        className={`flex min-h-control cursor-pointer items-center gap-2 px-2 py-1.5 hover:bg-panel ${i === active ? 'type-body-strong bg-panel text-ink' : 'type-body'}`}
                      >
                        {item.chart && (
                          <div className="grid h-8 w-12 shrink-0 overflow-hidden border border-line bg-canvas">
                            <ChartThumb meta={item.chart} />
                          </div>
                        )}
                        <div className="grid min-w-0 flex-1">
                          <span className="truncate">{item.name}</span>
                          {item.chart && (
                            <span className="type-caption truncate text-muted" title={item.detail}>
                              {item.detail}
                            </span>
                          )}
                        </div>
                        {!item.chart && (
                          <span className="type-caption shrink-0 text-muted">{item.detail}</span>
                        )}
                      </div>
                    ),
                )}
              </fieldset>
            ),
        )}
      </div>
      {!opening.visible && (
        <p className="type-caption text-muted">
          {items.length === 0 && term
            ? 'No charts or projects match.'
            : `Arrow keys move · Enter opens · ${navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'} Enter opens in a new tab · Esc closes`}
        </p>
      )}
    </>
  );
}
