/**
 * The stage a blog figure's live chart or table draws on. Until the live
 * drawing is there it shows the build-time stills (children: a `narrow` and a
 * `wide` one, shown by viewport as the landing's are) and holds the first
 * view's height, so hydrating moves nothing. Once drawn it is as tall as the
 * view on show, so a short view leaves no blank room. A chart's host has the
 * chart's height; a table sizes its own height from its rows. Under the stage,
 * the line a still needs when the live code is missing.
 */
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { DemoStill, type LiveChartState, StillNote } from '../../../demo';
import { CHART_HEIGHT } from './figure-heights';
import './blog-figure.css';

/** The stage's height in CSS pixels on a phone (`narrow`) and from 40rem up (`wide`). */
export type FigureHeights = { narrow: number; wide: number };

export type FigureStageProps = {
  /** The element OpenChart draws into, from `useLiveChart`. */
  hostRef: RefObject<HTMLDivElement | null>;
  hydrated: boolean;
  /** The live chart's state, from `useLiveChart`. */
  state: LiveChartState;
  /** The room the stage holds until the live drawing is there: the first view's. */
  heights: FigureHeights;
  /** The live chart's own `height` in px, when its spec sets one; otherwise the default chart height. */
  hostHeight?: number;
  /** True while the drawing is a table, which sizes its own height. */
  selfSized: boolean;
  /** The build-time stills, `data-still="narrow"` and `"wide"`. */
  children?: ReactNode;
};

/** The stills, the live host and the still note, in one stage. */
export function FigureStage({
  hostRef,
  hydrated,
  state,
  heights,
  hostHeight,
  selfSized,
  children,
}: FigureStageProps) {
  const showStill = !hydrated || state !== 'drawn';
  const style = {
    '--blog-figure-narrow': `${heights.narrow}px`,
    '--blog-figure-wide': `${heights.wide}px`,
    '--blog-chart-narrow': `${CHART_HEIGHT.narrow}px`,
    '--blog-chart-wide': `${CHART_HEIGHT.wide}px`,
    ...(hostHeight !== undefined && { '--blog-figure-host': `${hostHeight}px` }),
  } as CSSProperties;
  return (
    <>
      <div className="blog-figure-stage" style={style} data-drawn={showStill ? undefined : ''}>
        {showStill ? <DemoStill variant="demo">{children}</DemoStill> : null}
        <div
          ref={hostRef}
          className="blog-figure-host demo-live"
          data-drawn={showStill ? undefined : ''}
          data-self-sized={selfSized ? '' : undefined}
        />
      </div>
      <StillNote failed={state === 'failed'} />
    </>
  );
}
