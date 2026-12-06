/**
 * The frame DemoDesk wraps for refine and annotate: the stage with the build-time still
 * until the live chart draws, the chart's host, press targets over its parts
 * and the still's note, beside a named panel of the island's fields, its Undo
 * button and the demo control, with the demo pointer over both.
 *
 * The stage grows to the height OpenChart drew once the live chart is in;
 * before that the root's chart height (from the island's sizes) reserves it.
 */
import type { ReactNode, RefObject } from 'react';
import { UndoButton } from '../editor-look/UndoButton';
import { DemoControl } from './DemoControl';
import { DemoPointer } from './DemoPointer';
import { DemoStill } from './DemoStill';
import { type ChartSizes, chartHeightStyle } from './demo-stills';
import { type PartTarget, PartTargets } from './part-targets';
import { StillNote } from './StillNote';
import type { DemoPlayer } from './use-demo';
import type { LiveChartState } from './use-live-chart';
import '../styles/demo-still.css';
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
  hydrated,
  chartState,
  drawnHeight,
  targets,
  panelLabel,
  fields,
  undoLabel,
  onUndo,
  player,
  children,
  chapters = [],
  chapterIndex = 0,
  onSeek,
  footer,
}: DemoFrameProps) {
  const drawn = hydrated && chartState === 'drawn';
  return (
    <div ref={rootRef} className="demo-desk" style={chartHeightStyle(sizes)}>
      <div
        ref={stageRef}
        className="demo-stage"
        style={drawn && drawnHeight > 0 ? { minHeight: drawnHeight } : undefined}
      >
        {drawn ? null : <DemoStill>{children}</DemoStill>}
        <div ref={hostRef} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
        {drawn ? <PartTargets targets={targets} label="Parts of the chart" /> : null}
        <StillNote failed={chartState === 'failed'} />
      </div>
      <section className="demo-panel" aria-label={panelLabel}>
        {fields}
        <div className="demo-actions">
          <UndoButton
            label={undoLabel}
            disabled={!hydrated || undoLabel === null}
            onUndo={onUndo}
          />
          <DemoControl player={player} />
        </div>
      </section>
      {footer ? (
        <div className="demo-footer" data-demo-control="">
          {typeof footer === 'function' ? footer({ chapters, chapterIndex, onSeek }) : footer}
        </div>
      ) : null}
      <DemoPointer player={player} />
    </div>
  );
}
