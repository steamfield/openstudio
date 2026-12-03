/**
 * The publish section's island: the chart in a preview frame at Phone, Tablet
 * or Desktop width. Where the window is wide, the pointer fine and motion
 * allowed, the scroll picks the width, Desktop narrowing through Tablet to
 * Phone as the frame travels up the viewport (frame-scroll.ts), and a line
 * says so. The moment the reader picks a width, the scroll lets go for the rest
 * of the page view. Elsewhere (phones, narrow windows, reduced motion) the
 * frame starts at the widest preview that fits the column without scaling.
 *
 * Server render, before hydration and without JavaScript: the static Desktop
 * SVG (children), scaled to the column, with no toggle. If the live chart fails
 * to draw, the still stays and the toggle goes, since it could change nothing.
 */
import { type ReactNode, useId, useMemo, useRef, useState } from 'react';
import { type StudioProject, specFor } from '../../../lib/studio-demo';
import { StillNote } from '../../shared/StillNote';
import { useHydrated } from '../../shared/use-hydrated';
import { useLiveChart } from '../../shared/use-live-chart';
import {
  fitZoom,
  reservedHeight,
  type StageWidth,
  useStageWidth,
  widestFitting,
} from './stage-width';
import { useScrollStep } from './use-scroll-step';

/** One width the toggle offers, from core's `SIZE_PRESETS`, with the chart's height there. */
export type FrameWidth = StageWidth & { id: string; label: string };

export type PublishFrameProps = {
  project: StudioProject;
  /** The widths, narrowest first, as the editor's Size control lists them. */
  widths: FrameWidth[];
  /** The toggle's accessible name. */
  groupLabel: string;
  /** The frame's accessible name. */
  frameLabel: string;
  /** Said while the scroll drives the width. */
  followHint: string;
  /** The static SVG at the widest width. */
  children?: ReactNode;
};

/** The frame, its width toggle and readout, and the live chart. */
export function PublishFrame({
  project,
  widths,
  groupLabel,
  frameLabel,
  followHint,
  children,
}: PublishFrameProps) {
  const hydrated = useHydrated();
  const radioName = useId();
  const frame = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const widestFirst = [...widths].reverse();
  const widest = widestFirst[0];
  if (!widest) throw new Error('PublishFrame needs at least one width.');
  // The reader's first pick ends the scroll's control for this page view.
  const [chosen, setChosen] = useState<FrameWidth | null>(null);
  const scrollStep = useScrollStep(frame, widestFirst.length, chosen === null);
  const available = useStageWidth(stage);
  const resting = available === null ? widest : widestFitting(widths, available);
  const current = chosen ?? (scrollStep === null ? resting : widestFirst[scrollStep]) ?? resting;
  // OpenChart lays the chart out again at each width; nothing here scales its marks.
  const spec = useMemo(() => specFor(project, { width: current.width }), [project, current.width]);
  const chart = useLiveChart(host, spec, { label: 'publish' }).state;
  const showFallback = !hydrated || chart !== 'drawn';
  const controls = hydrated && chart !== 'failed';

  return (
    <section ref={frame} className="publish-frame" aria-label={frameLabel}>
      {controls ? (
        <div className="publish-toolbar">
          <div role="radiogroup" aria-label={groupLabel} className="publish-widths">
            {widths.map((option) => (
              <label key={option.id} className="publish-width">
                <input
                  type="radio"
                  name={radioName}
                  className="sr-only"
                  value={option.id}
                  checked={option.id === current.id}
                  onChange={() => setChosen(option)}
                />
                {option.label}
              </label>
            ))}
          </div>
          <div className="publish-readout">
            <p>{`${current.label}, ${current.width} px wide`}</p>
            {scrollStep !== null ? <p className="publish-hint">{followHint}</p> : null}
          </div>
        </div>
      ) : null}
      <div
        ref={stage}
        className="publish-stage"
        style={hydrated ? { minHeight: `${reservedHeight(widths, available)}px` } : undefined}
      >
        {showFallback ? <div className="publish-fallback">{children}</div> : null}
        <div
          className="publish-device"
          data-drawn={showFallback ? undefined : ''}
          style={{ width: `${current.width}px`, zoom: fitZoom(current.width, available) }}
        >
          <div ref={host} className="publish-chart" />
        </div>
      </div>
      <StillNote failed={chart === 'failed'} />
    </section>
  );
}
