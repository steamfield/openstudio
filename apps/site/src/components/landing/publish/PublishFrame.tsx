/**
 * The publish section's island: the chart in a preview frame at Phone, Tablet
 * or Desktop width. Where the page is wide, the pointer fine and motion allowed,
 * the scroll picks the width first, Desktop narrowing through Tablet to Phone
 * as the frame travels up the viewport (frame-scroll.ts). The moment the reader
 * presses a width, the scroll lets go for the rest of the page view.
 *
 * Server render, before hydration and without JavaScript: the static Desktop
 * SVG (children), scaled to the column, with no toggle. Reduced motion and
 * coarse pointers get the Desktop width with the toggle.
 */
import { type ReactNode, useRef, useState } from 'react';
import type { StudioProject } from '../../../lib/studio-demo';
import { StillNote } from '../../shared/StillNote';
import { useHydrated } from '../../shared/use-hydrated';
import { useFitZoom } from './use-fit-zoom';
import { useMountedChart } from './use-mounted-chart';
import { useScrollStep } from './use-scroll-step';

/** One width the toggle offers, from core's `SIZE_PRESETS`. */
export type FrameWidth = { id: string; label: string; width: number };

export type PublishFrameProps = {
  project: StudioProject;
  /** The widths, narrowest first, as the editor's Size control lists them. */
  widths: FrameWidth[];
  /** The toggle's accessible name. */
  groupLabel: string;
  /** The static SVG at the widest width. */
  children?: ReactNode;
};

/** The frame, its width toggle and readout, and the live chart. */
export function PublishFrame({ project, widths, groupLabel, children }: PublishFrameProps) {
  const hydrated = useHydrated();
  const frame = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const widestFirst = [...widths].reverse();
  const widest = widestFirst[0];
  if (!widest) throw new Error('PublishFrame needs at least one width.');
  // The reader's first press ends the scroll's control for this page view.
  const [chosen, setChosen] = useState<FrameWidth | null>(null);
  const scrollStep = useScrollStep(frame, widestFirst.length, chosen === null);
  const current = chosen ?? (scrollStep === null ? widest : widestFirst[scrollStep]) ?? widest;
  const zoom = useFitZoom(stage, current.width);
  const chart = useMountedChart(host, project, current.width);
  const showFallback = !hydrated || chart !== 'drawn';

  return (
    <div ref={frame} className="publish-frame">
      {hydrated ? (
        <div className="publish-toolbar">
          <fieldset className="publish-widths">
            <legend className="sr-only">{groupLabel}</legend>
            {widths.map((option) => (
              <button
                key={option.id}
                type="button"
                className="publish-width"
                aria-pressed={option.id === current.id}
                onClick={() => setChosen(option)}
              >
                {option.label}
              </button>
            ))}
          </fieldset>
          <p className="publish-readout">{`${current.label}, ${current.width} px wide`}</p>
        </div>
      ) : null}
      <div ref={stage} className="publish-stage">
        {showFallback ? <div className="publish-fallback">{children}</div> : null}
        <div
          className="publish-device"
          data-drawn={showFallback ? undefined : ''}
          style={{ width: `${current.width}px`, zoom }}
        >
          <div ref={host} className="publish-chart" />
        </div>
      </div>
      <StillNote failed={chart === 'failed'} />
    </div>
  );
}
