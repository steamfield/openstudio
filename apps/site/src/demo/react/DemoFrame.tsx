/**
 * The frame DemoDesk wraps for refine and annotate: the stage with the build-time still
 * until the live chart draws, the chart's host, press targets over its parts
 * and the still's note, beside a named panel of the island's fields, its Undo
 * button and the demo control, with the demo pointer over both.
 *
 * The stage reserves the drawn chart's height before the docked playbar.
 * The loading slot owns positioning because OpenChart positions its host.
 * The fixed host keeps its drawing size, and targets keep the stage as their
 * origin. Before the first draw, the build-time still reserves the height.
 */
import { type CSSProperties, type ReactNode, type RefObject, useMemo, useRef } from 'react';
import type { SupportedSpec } from '../../lib/studio-demo';
import { UndoButton } from '../editor-look/UndoButton';
import { DemoControl } from './DemoControl';
import { DemoPlaybar } from './DemoPlaybar';
import { DemoPointer } from './DemoPointer';
import { DemoStill } from './DemoStill';
import { type ChartSizes, chartHeightStyle, STILL_WIDTHS } from './demo-stills';
import { type PartTarget, PartTargets } from './part-targets';
import { PinnedChart, usePinnedChartHeight } from './pinned-chart/PinnedChart';
import { StillNote } from './StillNote';
import type { DemoPlayer } from './use-demo';
import type { LiveChartState } from './use-live-chart';
import '../styles/demo-desk.css';
import '../editor-look/editor-look.css';

export type DemoFrameProps = {
  /** The island's root, which the pointer player plays in. */
  rootRef: RefObject<HTMLDivElement | null>;
  /** From `useMeasuredStage`. */
  stageRef: RefObject<HTMLDivElement | null>;
  /** The element the live chart draws into. */
  hostRef: RefObject<HTMLDivElement | null>;
  sizes: ChartSizes;
  /** Derives this island’s compact drawing without changing the full chart. */
  compactSpec?: (height: number) => SupportedSpec;
  /** Keeps an edited part visible when the renderer cannot fit it in a shorter drawing. */
  minimumPinnedHeight?: number;
  hydrated: boolean;
  chartState: LiveChartState;
  /** The drawn SVG's height from `useMeasuredStage`, or 0 before a draw. */
  drawnHeight: number;
  /** Press targets over the drawn chart's parts. */
  targets: readonly PartTarget[];
  /** The panel's accessible name. */
  panelLabel: string;
  /** The island's fields. */
  fields: ReactNode;
  /** The step Undo would take back, or null when there is none. */
  undoLabel: string | null;
  /** The server's resting Undo label, to keep stacked playback the same height. */
  restingUndoLabel?: string | null;
  onUndo: () => void;
  player: DemoPlayer;
  /** The build-time stills of the end state (`demoStills`). */
  children?: ReactNode;
  chapters?: readonly { caption: string }[];
  chapterIndex?: number;
  onSeek?: (chapter: number) => void | Promise<void>;
  /** The caller owns chapter navigation; the frame adds no step-list UI. */
  footer?:
    | ReactNode
    | ((navigation: {
        chapters: readonly { caption: string }[];
        chapterIndex: number;
        onSeek?: (chapter: number) => void | Promise<void>;
      }) => ReactNode);
};

/** The shared frame, with optional chapter navigation spanning its full grid row. */
export function DemoFrame({
  rootRef,
  stageRef,
  hostRef,
  sizes,
  compactSpec,
  minimumPinnedHeight = 120,
  hydrated,
  chartState,
  drawnHeight,
  targets,
  panelLabel,
  fields,
  undoLabel,
  restingUndoLabel,
  onUndo,
  player,
  children,
  chapters = [],
  chapterIndex = 0,
  onSeek,
  footer,
}: DemoFrameProps) {
  const panelRef = useRef<HTMLElement>(null);
  const viewportHeight = usePinnedChartHeight(player.docked, panelRef);
  const pinnedHeight = Math.max(minimumPinnedHeight, viewportHeight);
  const drawn = hydrated && chartState === 'drawn';
  const compact = useMemo(
    () => (player.docked && drawn && compactSpec ? compactSpec(pinnedHeight) : null),
    [compactSpec, pinnedHeight, player.docked, drawn],
  );
  const chartStyle: CSSProperties & {
    '--demo-stacked-overflow': string;
    '--demo-still-narrow-width': string;
    '--demo-still-wide-width': string;
  } = {
    ...chartHeightStyle(sizes),
    '--demo-still-narrow-width': `${STILL_WIDTHS.narrow}px`,
    '--demo-still-wide-width': `${STILL_WIDTHS.wide}px`,
    '--demo-stacked-overflow': `${sizes.drawn.narrow - (sizes.host?.narrow ?? sizes.drawn.narrow)}px`,
  };
  const stageStyle =
    drawn && drawnHeight > 0
      ? {
          minHeight: drawnHeight,
        }
      : undefined;
  return (
    <div ref={rootRef} className="demo-desk" style={chartStyle}>
      <div
        ref={stageRef}
        className="demo-stage"
        data-docked={player.docked ? '' : undefined}
        style={stageStyle}
      >
        {drawn ? null : <DemoStill>{children}</DemoStill>}
        <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
          <div ref={hostRef} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
        </div>
        {drawn ? <PartTargets targets={targets} label="Parts of the chart" /> : null}
        <StillNote failed={chartState === 'failed'} />
        <DemoPlaybar player={player} />
      </div>
      <section ref={panelRef} className="demo-panel" aria-label={panelLabel}>
        {fields}
        <div className="demo-actions">
          <UndoButton
            label={undoLabel}
            restingLabel={restingUndoLabel}
            disabled={!hydrated || undoLabel === null}
            onUndo={onUndo}
          />
          {!player.docked ? <DemoControl player={player} /> : null}
        </div>
      </section>
      {footer ? (
        <div className="demo-footer" data-demo-control="">
          {typeof footer === 'function' ? footer({ chapters, chapterIndex, onSeek }) : footer}
        </div>
      ) : null}
      <DemoPointer player={player} />
      {compact ? (
        <PinnedChart
          spec={compact}
          height={pinnedHeight}
          sideRef={panelRef}
          label={`pinned ${panelLabel}`}
        />
      ) : null}
    </div>
  );
}
