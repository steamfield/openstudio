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
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { TABLE_SIZES, TABLES_SCRIPT } from '../../../landing/tables';
import { specFor } from '../../../lib/studio-demo';
import {
  DemoControl,
  type DemoHandlers,
  DemoPlaybar,
  DemoPointer,
  useDemoPointer,
} from '../../shared/demo-pointer';
import { chartHeightStyle } from '../../shared/demo-stills';
import { StillNote } from '../../shared/StillNote';
import { useHydrated } from '../../shared/use-hydrated';
import { useLiveChart } from '../../shared/use-live-chart';
import { STACKED_QUERY, useMediaQuery } from '../../shared/use-media-query';
import { enterSearch, whenFiltered } from './table-search';
import { END_PROJECT, START_PROJECT } from './table-states';
import '../../shared/demo-still.css';
import './tables-desk.css';

/** Which of the two orders the table's spec gives: the script's start or its end. */
type Phase = 'start' | 'end';

/** The island. `children` is the build-time stills of the end state (`demoStills`). */
export function TablesDemo({ children }: { children?: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const [phase, setPhase] = useState<Phase>('end');
  const spec = useMemo(() => specFor(phase === 'start' ? START_PROJECT : END_PROJECT), [phase]);
  // Drawn before the figure's entrance, so the reader never sees the still: it
  // is drawn at a fixed width, and the live table fills the figure at any width.
  const live = useLiveChart(hostRef, spec, { label: 'tables', waitForEntrance: false });
  const { chart } = live;
  // The input the script last typed into, until OpenChart's filter has landed.
  const typedInto = useRef<HTMLInputElement | null>(null);
  // The phase whose spec change a replay waits for, so the rows enter once.
  const replayAfter = useRef<Phase | null>(null);

  // Runs after useLiveChart has drawn the phase's spec, so the remount starts from it.
  useEffect(() => {
    if (replayAfter.current !== phase) return;
    replayAfter.current = null;
    chart.current?.replay();
  }, [phase, chart]);

  /** Shows `next`'s order with the reader's search and sort cleared, by remounting the table. */
  const show = (next: Phase) => {
    typedInto.current = null;
    if (phase === next) chart.current?.replay();
    else {
      replayAfter.current = next;
      setPhase(next);
    }
  };

  const handlers: DemoHandlers = {
    reset: () => show('start'),
    showEnd: () => show('end'),
    type: ({ element, text }) => {
      if (!(element instanceof HTMLInputElement)) return;
      enterSearch(element, text);
      typedInto.current = element;
    },
    settle: async () => {
      const host = hostRef.current;
      const typed = typedInto.current;
      if (host && typed) await whenFiltered(host, typed);
      typedInto.current = null;
      await live.settle();
    },
  };
  const docked = useMediaQuery(STACKED_QUERY, false);
  const player = useDemoPointer(rootRef, TABLES_SCRIPT, handlers, {
    label: 'tables',
    dock: { stageRef, docked },
  });
  const drawn = hydrated && live.state === 'drawn';

  return (
    <div ref={rootRef} className="tables-desk" style={chartHeightStyle(TABLE_SIZES)}>
      <div ref={stageRef} className="demo-stage">
        {drawn ? null : <div className="demo-fallback">{children}</div>}
        <div ref={hostRef} className="tables-host demo-live" data-drawn={drawn ? '' : undefined} />
        <StillNote failed={live.state === 'failed'} />
        <DemoPlaybar player={player} />
      </div>
      <div className="tables-actions">{!player.docked && <DemoControl player={player} />}</div>
      <DemoPointer player={player} />
    </div>
  );
}
