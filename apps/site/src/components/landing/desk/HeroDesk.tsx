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

import { type CSSProperties, type ReactNode, useMemo, useRef, useState } from 'react';
import {
  bindField,
  DemoControl,
  type DemoHandlers,
  DemoPlaybar,
  DemoPointer,
  type DemoProjectOptions,
  DemoStill,
  type DemoTiming,
  PHONE_QUERY,
  PinnedChart,
  StillNote,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
  useMediaQuery,
  usePinnedChartHeight,
} from '../../../demo';
import {
  DESK_PHONE_HEIGHT,
  DESK_SCRIPT,
  DESK_STILLS,
  type DeskChartType,
  type DeskTabId,
  deskCopy,
} from '../../../landing/desk';
import { highlightedSeries, seriesNames, titleOf } from '../../../lib/studio-data';
import { demoContext, specFor } from '../../../lib/studio-demo';
import { compactSpec } from './compact-spec';
import { DeskInspector } from './DeskInspector';
import { endDesk, isStartDesk, startDesk, titleCall } from './desk-state';
import { useDeskDocked } from './use-desk-docked';
import './desk.css';

const PROJECT_OPTIONS = {
  start: () => startDesk().project,
  end: endDesk,
  context: () => demoContext('desk'),
  fieldCall: (_project, key, text) => (key === 'title' ? titleCall(text) : null),
  fieldValue: (project, key) => (key === 'title' ? titleOf(project) : undefined),
  draftUndo: true,
} satisfies DemoProjectOptions;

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
  const [tab, setTab] = useState<DeskTabId>('refine');
  const [selecting, setSelecting] = useState(false);
  const state = useDemoProject(PROJECT_OPTIONS);
  const project = state.project;
  const draft = state.draftValue?.text ?? titleOf(project);
  const spec = useMemo(() => specFor(project, { chromeLayout: 'subtract' }), [project]);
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

  const typeTitle = bindField(state, (element) =>
    element instanceof HTMLInputElement ? 'title' : null,
  );
  const handlers: DemoHandlers = {
    reset: () => {
      state.reset();
      setTab('chart-type');
      setSelecting(false);
    },
    showEnd: () => {
      state.showEnd();
      setTab('refine');
      setSelecting(false);
    },
    type: (typing) => {
      setSelecting(false);
      typeTitle(typing);
    },
    settle: chart.settle,
  };
  const player = useDemo(root, DESK_SCRIPT, handlers, {
    id: 'landing/hero',
    label: 'hero desk',
    timing,
    dock: { stageRef: paper, docked, wholeIsland: true },
  });

  const series = seriesNames(state.project);
  const highlighted = highlightedSeries(state.project);
  // Keep the paper occupied across the player's reset, until the live chart can replace it.
  const showStill = chart.state !== 'drawn';

  return (
    <>
      <p className="desk-caption">
        <span>{deskCopy.period}</span>
        <span className={showStill ? 'invisible' : undefined}>{deskCopy.invitation}</span>
      </p>
      <div ref={root} className="desk" style={DESK_HEIGHTS}>
        <div ref={paper} className="desk-paper" data-motion-part>
          {showStill ? (
            <DemoStill variant="desk" state={isStartDesk(state.history.project) ? 'start' : 'end'}>
              {children}
            </DemoStill>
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
            tab={tab}
            chartType={state.project.chartType}
            draft={draft}
            selecting={selecting}
            series={series}
            highlighted={highlighted}
            refusal={state.refusal}
            undoLabel={state.undoLabel}
            canUndo={state.undoLabel !== null}
            control={
              !player.docked ? <DemoControl player={player} className="desk-control" /> : null
            }
            onTab={setTab}
            onChartType={(choice: DeskChartType) => {
              state.apply({ name: 'chartType.choose', input: { type: choice.type } });
              setSelecting(false);
            }}
            onTitleClick={() => {
              if (player.playing) setSelecting(true);
            }}
            onDraft={(text) => {
              state.draft('title', text);
              // Returning to the committed value leaves the previous Undo step available.
              if (text === titleOf(state.history.project)) state.commit('title');
              setSelecting(false);
            }}
            onCommitTitle={() => {
              state.commit('title');
              setSelecting(false);
            }}
            onHighlight={(name, on) => {
              state.apply((project) => {
                const current = highlightedSeries(project);
                const values = seriesNames(project).filter((candidate) =>
                  candidate === name ? on : current.includes(candidate),
                );
                return { name: 'colors.setHighlight', input: { values } };
              });
              setSelecting(false);
            }}
            onUndo={() => {
              state.undo();
              setSelecting(false);
            }}
          />
        </div>
        <DemoPointer player={player} />
        {compact ? (
          <PinnedChart
            label="pinned hero desk"
            spec={compact}
            height={pinnedHeight}
            sideRef={side}
          />
        ) : null}
      </div>
    </>
  );
}
