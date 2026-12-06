/**
 * The tables section's island: the world energy table, drawn by OpenChart
 * through `mountVisualization`, with OpenChart's own search box and sortable
 * headers, which the reader uses directly. It mounts as soon as the island
 * hydrates, so its rows' staggered entrance plays as the frame fades in and the
 * table already fills the figure's width when it shows. The demo pointer
 * plays TABLES_SCRIPT once: it types "fossil" into the search, then sorts by
 * 2024 high to low. Below 1024px its control and captions dock in the stage.
 *
 * Server render, without JavaScript and under reduced motion: every row, by 2024
 * high to low, with the build-time stills (children) standing in for the table
 * until the live one draws. The search stays the reader's: mount draws a table
 * as its spec orders it and can't start it searched, so a searched end state
 * would draw every row and filter them a moment later.
 */

import { type ReactNode, useEffect, useMemo, useRef } from 'react';
import {
  chartHeightStyle,
  DemoControl,
  type DemoHandlers,
  DemoPlaybar,
  DemoPointer,
  DemoStill,
  STACKED_QUERY,
  StillNote,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
  useMediaQuery,
} from '../../../demo';
import { TABLE_SIZES, TABLES_SCRIPT } from '../../../landing/tables';
import { demoContext, specFor } from '../../../lib/studio-demo';
import { enterSearch, whenFiltered } from './table-search';
import { end, start } from './table-states';
import '../../../demo/styles/demo-still.css';
import './tables-desk.css';

const projectOptions = {
  start,
  end,
  context: () => demoContext('tables'),
  // OpenChart owns search and sorting; neither is a project text draft.
  fieldCall: () => null,
  fieldValue: () => undefined,
};

/** The island. `children` is the build-time stills of the end state (`demoStills`). */
export function TablesDemo({ children }: { children?: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const project = useDemoProject(projectOptions);
  const spec = useMemo(() => specFor(project.project), [project.project]);
  // Drawn before the figure's entrance, so the reader never sees the still: it
  // is drawn at a fixed width, and the live table fills the figure at any width.
  const live = useLiveChart(hostRef, spec, { label: 'tables', waitForEntrance: false });
  const { chart } = live;
  // The input the script last typed into, until OpenChart's filter has landed.
  const typedInto = useRef<HTMLInputElement | null>(null);
  // Replay the replacement project once its spec has reached the mount.
  const replayAfter = useRef<typeof project.project | null>(null);
  const searchWait = useRef<AbortController | null>(null);
  useEffect(() => () => searchWait.current?.abort(), []);

  // Runs after useLiveChart applies the replacement project to the mount.
  useEffect(() => {
    if (!replayAfter.current || replayAfter.current === project.project) return;
    replayAfter.current = null;
    chart.current?.replay();
  }, [project.project, chart]);

  /** Replays the table after the new project's sort has drawn, clearing reader search. */
  const show = (replace: () => void) => {
    searchWait.current?.abort();
    typedInto.current = null;
    replayAfter.current = project.project;
    replace();
  };

  const handlers: DemoHandlers = {
    reset: () => show(project.reset),
    showEnd: () => show(project.showEnd),
    type: ({ element, text }) => {
      if (!(element instanceof HTMLInputElement)) return;
      enterSearch(element, text);
      typedInto.current = element;
    },
    settle: async () => {
      const host = hostRef.current;
      const typed = typedInto.current;
      if (host && typed) {
        const waiting = new AbortController();
        searchWait.current?.abort();
        searchWait.current = waiting;
        await whenFiltered(host, typed, waiting.signal);
        if (waiting.signal.aborted) return;
        searchWait.current = null;
      }
      typedInto.current = null;
      await live.settle();
    },
  };
  const docked = useMediaQuery(STACKED_QUERY, false);
  const player = useDemo(rootRef, TABLES_SCRIPT, handlers, {
    id: 'landing/tables',
    label: 'tables',
    dock: { stageRef, docked },
  });
  const drawn = hydrated && live.state === 'drawn';

  return (
    <div ref={rootRef} className="tables-desk" style={chartHeightStyle(TABLE_SIZES)}>
      <div ref={stageRef} className="demo-stage">
        {drawn ? null : <DemoStill variant="demo">{children}</DemoStill>}
        <div ref={hostRef} className="tables-host demo-live" data-drawn={drawn ? '' : undefined} />
        <StillNote failed={live.state === 'failed'} />
        <DemoPlaybar player={player} />
      </div>
      <div className="tables-actions">{!player.docked && <DemoControl player={player} />}</div>
      <DemoPointer player={player} />
    </div>
  );
}
