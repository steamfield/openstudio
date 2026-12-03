/**
 * The tables section's island: the world energy table, drawn by OpenChart
 * through `mountVisualization`, with OpenChart's own search box and sortable
 * headers, which the reader uses directly. Its rows enter in OpenChart's
 * staggered entrance once the frame has finished its own. The demo pointer
 * plays TABLES_SCRIPT once: it types "a" into the search, then sorts by 2024.
 *
 * Server render, without JavaScript, under reduced motion and on a coarse
 * pointer before Play: the script's end state, with the build-time SVG
 * (children) standing in for the table until the live one draws.
 */
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { TABLE_SEARCH, TABLES_SCRIPT } from '../../../landing/tables';
import { specFor } from '../../../lib/studio-demo';
import {
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  useDemoPointer,
} from '../../shared/demo-pointer';
import { StillNote } from '../../shared/StillNote';
import { useHydrated } from '../../shared/use-hydrated';
import { useDemoChart } from '../refine/use-demo-chart';
import { enterSearch, searchInputOf, whenFiltered } from './table-search';
import { END_PROJECT, START_PROJECT } from './table-states';
import './tables-desk.css';

/** Which of the two orders the table's spec gives: the script's start or its end. */
type Phase = 'start' | 'end';

/** The island. `children` is the build-time SVG of the end state. */
export function TablesDemo({ children }: { children?: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const [phase, setPhase] = useState<Phase>('end');
  const spec = useMemo(() => specFor(phase === 'start' ? START_PROJECT : END_PROJECT), [phase]);
  const demoChart = useDemoChart(hostRef, spec, { interaction: 'read', label: 'The tables demo' });
  const { chart, draws } = demoChart;
  // A search asked for before the table had a search box to type into. The
  // island starts in the end state, so its first draw takes the script's search.
  const wantedSearch = useRef<string | null>(TABLE_SEARCH);
  // The input the script last typed into, until OpenChart's filter has landed.
  const typedInto = useRef<HTMLInputElement | null>(null);
  // Set when a reset changes the spec: the replay waits for that update, so the rows enter once.
  const replayAfterUpdate = useRef(false);

  const search = (text: string) => {
    const input = searchInputOf(hostRef.current);
    if (!input) {
      wantedSearch.current = text;
      return;
    }
    wantedSearch.current = null;
    if (input.value !== text) enterSearch(input, text);
  };

  useEffect(() => {
    const wanted = wantedSearch.current;
    if (draws > 0 && wanted !== null) search(wanted);
  });

  // Runs after useDemoChart has drawn the start spec, so the remount starts from it.
  useEffect(() => {
    if (!replayAfterUpdate.current || phase !== 'start') return;
    replayAfterUpdate.current = false;
    chart.current?.replay();
  }, [phase, chart]);

  const handlers: DemoHandlers = {
    // Remounting clears the reader's search and sort; the rows enter again.
    reset: () => {
      wantedSearch.current = null;
      typedInto.current = null;
      if (phase === 'start') chart.current?.replay();
      else {
        replayAfterUpdate.current = true;
        setPhase('start');
      }
    },
    showEnd: () => {
      setPhase('end');
      search(TABLE_SEARCH);
    },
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
      await demoChart.whenDrawn();
    },
  };
  const player = useDemoPointer(rootRef, TABLES_SCRIPT, handlers, { label: 'tables' });
  const live = hydrated && demoChart.state === 'drawn';

  return (
    <div ref={rootRef} className="tables-desk">
      <div className="tables-stage">
        {live ? null : <div className="tables-fallback">{children}</div>}
        <div ref={hostRef} className="tables-host" data-drawn={live ? '' : undefined} />
        <StillNote failed={demoChart.state === 'failed'} />
      </div>
      <div className="tables-actions">
        <DemoControl player={player} />
      </div>
      <DemoPointer player={player} />
    </div>
  );
}
