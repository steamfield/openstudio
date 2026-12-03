/**
 * The hero's working desk: core's revenue chart on its paper beside an
 * inspector (Chart type, Refine with Title and Highlight, and Undo). Every
 * change runs a real operation through studio-demo's `runOperation`, and the
 * chart redraws in place through `mountVisualization`, so OpenChart's own
 * transition plays.
 *
 * The pointer player plays the desk's script once the hero's entrance is over
 * (src/landing/desk.ts). The server render, and the island under reduced
 * motion, on a coarse pointer and before GSAP loads, is the script's end
 * state, with the build-time SVGs (children) on the paper until the live chart
 * draws. The controls work for the reader before, during and after the script.
 */
import { type ReactNode, type RefObject, useMemo, useRef, useState } from 'react';
import { DESK_SCRIPT, type DeskChartType } from '../../../landing/desk';
import { highlightedSeries, seriesNames } from '../../../lib/studio-data';
import { specFor } from '../../../lib/studio-demo';
import {
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  type DemoTiming,
  useDemoPointer,
} from '../../shared/demo-pointer';
import { StillNote } from '../../shared/StillNote';
import { useHydrated } from '../../shared/use-hydrated';
import { useLiveChart } from '../../shared/use-live-chart';
import { DeskInspector } from './DeskInspector';
import {
  applyCall,
  canUndo,
  type DeskState,
  endDesk,
  startDesk,
  titleCall,
  titleOf,
  undoLabel,
  undoPress,
} from './desk-state';
import './desk.css';

export type HeroDeskProps = {
  /** The end state drawn at build time at each of the paper's widths, shown until the live chart draws. */
  children?: ReactNode;
  /** The pointer's pace; the landing page's by default. Keep its identity across renders. */
  timing?: Partial<DemoTiming>;
};

/** The desk island. */
export function HeroDesk({ children, timing }: HeroDeskProps) {
  const hydrated = useHydrated();
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<DeskState>(endDesk);
  const spec = useMemo(() => specFor(state.project), [state.project]);
  const chart = useLiveChart(host, spec, { label: 'hero desk' });

  const commitTitle = (text: string) =>
    setState((before) =>
      text === titleOf(before.project)
        ? { ...before, selecting: false }
        : applyCall(before, titleCall(text)),
    );

  const handlers: DemoHandlers = {
    reset: () => setState(startDesk()),
    showEnd: () => setState(endDesk()),
    type: ({ text, complete }) => {
      setState((before) => ({ ...before, draft: text, selecting: false }));
      if (complete) commitTitle(text);
    },
    settle: chart.settle,
  };
  const player = useDemoPointer(root as RefObject<HTMLElement | null>, DESK_SCRIPT, handlers, {
    label: 'hero desk',
    timing,
  });

  const series = seriesNames(state.project);
  const highlighted = highlightedSeries(state.project);
  // The build-time SVG is the end state; any other state waits for the live chart.
  const showStill = chart.state !== 'drawn' && state.project === endDesk().project;

  return (
    <div ref={root} className="desk">
      <div className="desk-paper" data-motion-part>
        {showStill ? <div className="desk-still">{children}</div> : null}
        <div
          ref={host}
          className="desk-chart"
          data-drawn={chart.state === 'drawn' ? '' : undefined}
        />
        <StillNote failed={chart.state === 'failed'} className="desk-still-note" />
      </div>
      <div className="desk-side" inert={!hydrated}>
        <DeskInspector
          tab={state.tab}
          chartType={state.project.chartType}
          draft={state.draft}
          selecting={state.selecting}
          series={series}
          highlighted={highlighted}
          refusal={state.refusal}
          undoLabel={undoLabel(state)}
          canUndo={canUndo(state)}
          control={<DemoControl player={player} className="desk-control" />}
          onTab={(tab) => setState((before) => ({ ...before, tab }))}
          onChartType={(choice: DeskChartType) =>
            setState((before) =>
              applyCall(before, { name: 'chartType.choose', input: { type: choice.type } }),
            )
          }
          onTitleClick={() => {
            if (player.playing) setState((before) => ({ ...before, selecting: true }));
          }}
          onDraft={(draft) => setState((before) => ({ ...before, draft, selecting: false }))}
          onCommitTitle={() => commitTitle(state.draft)}
          onHighlight={(name, on) =>
            setState((before) => {
              const current = highlightedSeries(before.project);
              const values = seriesNames(before.project).filter((candidate) =>
                candidate === name ? on : current.includes(candidate),
              );
              return applyCall(before, { name: 'colors.setHighlight', input: { values } });
            })
          }
          onUndo={() => setState(undoPress)}
        />
      </div>
      <DemoPointer player={player} />
    </div>
  );
}
