/**
 * The hero's working desk: core's revenue chart on its paper beside an
 * inspector (Chart type, Refine with Title and Highlight, and Undo). Every
 * change runs a real operation through studio-demo's `runOperation`, and the
 * chart redraws in place through `mountVisualization`, so OpenChart's own
 * transition plays.
 *
 * The pointer player plays the desk's script once the hero's entrance is over
 * (src/landing/desk.ts). The server render, and the island under reduced
 * motion and before GSAP loads, is the script's end state, with the build-time
 * SVGs (children) on the paper until the live chart draws. The controls work for the reader before, during and after the script.
 */
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DESK_PHONE_HEIGHT,
  DESK_SCRIPT,
  DESK_STILLS,
  type DeskChartType,
} from '../../../landing/desk';
import { highlightedSeries, seriesNames, titleOf } from '../../../lib/studio-data';
import { runOperation, specFor } from '../../../lib/studio-demo';
import {
  DemoControl,
  type DemoHandlers,
  DemoPlaybar,
  DemoPointer,
  type DemoTiming,
  useDemoPointer,
} from '../../shared/demo-pointer';
import { PinnedChart, usePinnedChartHeight } from '../../shared/pinned-chart/PinnedChart';
import { StillNote } from '../../shared/StillNote';
import { useHydrated } from '../../shared/use-hydrated';
import { useLiveChart } from '../../shared/use-live-chart';
import { PHONE_QUERY, useMediaQuery } from '../../shared/use-media-query';
import { compactSpec } from './compact-spec';
import { DeskInspector } from './DeskInspector';
import {
  applyCall,
  canUndo,
  type DeskState,
  endDesk,
  hasTitleDraft,
  isStartDesk,
  startDesk,
  titleCall,
  undoLabel,
  undoPress,
} from './desk-state';
import { useDeskDocked } from './use-desk-docked';
import './desk.css';

const DESK_HEIGHTS: CSSProperties & {
  '--desk-phone-height': string;
  '--desk-height-wide': string;
  '--desk-height-narrow': string;
} = {
  '--desk-phone-height': `${DESK_PHONE_HEIGHT}px`,
  '--desk-height-wide': `${DESK_STILLS[0].height}px`,
  '--desk-height-narrow': `${DESK_STILLS[1].height}px`,
};

/** Inputs for the live desk and its build-time chart fallback. */
export type HeroDeskProps = {
  /** The start and end states drawn at build time at each paper width, until the live chart draws. */
  children?: ReactNode;
  /** The pointer's pace; the landing page's by default. Keep its identity across renders. */
  timing?: Partial<DemoTiming>;
};

/** The desk island. */
export function HeroDesk({ children, timing }: HeroDeskProps) {
  const hydrated = useHydrated();
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const docked = useDeskDocked(root, paper, side);
  const pinnedHeight = usePinnedChartHeight(docked === true, side);
  const inspectorStyle: CSSProperties & { '--desk-pinned-chart-height': string } = {
    '--desk-pinned-chart-height': `${pinnedHeight}px`,
  };
  const [state, setState] = useState<DeskState>(endDesk);
  const { project, draft, context } = state;
  const drafting = hasTitleDraft(state);
  const spec = useMemo(() => {
    const preview = drafting ? runOperation(project, titleCall(draft), context) : null;
    return specFor(preview?.ok ? preview.project : project, { chromeLayout: 'subtract' });
  }, [project, draft, context, drafting]);
  const phone = useMediaQuery(PHONE_QUERY, false);
  const mainSpec = useMemo(
    () => (phone ? compactSpec(spec, DESK_PHONE_HEIGHT) : spec),
    [phone, spec],
  );
  const chart = useLiveChart(host, hydrated ? mainSpec : null, {
    label: 'hero desk',
    waitForEntrance: false,
  });
  const compact = useMemo(
    () => (docked && chart.state === 'drawn' ? compactSpec(spec, pinnedHeight) : null),
    [docked, chart.state, spec, pinnedHeight],
  );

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
    dock: { stageRef: paper, docked, wholeIsland: true },
  });

  const series = seriesNames(state.project);
  const highlighted = highlightedSeries(state.project);
  // Keep the paper occupied across the player's reset, until the live chart can replace it.
  const showStill = chart.state !== 'drawn';

  return (
    <div ref={root} className="desk" style={DESK_HEIGHTS}>
      <div ref={paper} className="desk-paper" data-motion-part>
        {showStill ? (
          <div className="desk-still" data-state={isStartDesk(state.project) ? 'start' : 'end'}>
            {children}
          </div>
        ) : null}
        <div className="desk-chart-slot" data-drawn={chart.state === 'drawn' ? '' : undefined}>
          <div ref={host} className="desk-chart" />
        </div>
        <StillNote failed={chart.state === 'failed'} className="desk-still-note" />
        <DemoPlaybar player={player} />
      </div>
      <div
        ref={side}
        className="desk-side"
        style={docked ? inspectorStyle : undefined}
        inert={!hydrated}
      >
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
          control={!player.docked ? <DemoControl player={player} className="desk-control" /> : null}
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
      {compact ? (
        <PinnedChart label="pinned hero desk" spec={compact} height={pinnedHeight} sideRef={side} />
      ) : null}
    </div>
  );
}
