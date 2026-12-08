/**
 * The embed-compare figure's island: the same chart in two frames, one above
 * the other, at a page width the reader sets by dragging the frames' right edge
 * (a slider, so the keyboard moves it too). The first frame is a fixed-height
 * iframe, its height measured once from the chart's first draw at 720 px wide,
 * the middle of the range; at any other width the chart inside takes the height
 * it needs, so a narrower page crops the bottom of the chart and a wider one
 * leaves empty space under it. The second frame is an iframe the host page
 * resizes to the chart's height at each width. Both are containers standing in
 * for real iframes (the chart draws straight into them), and the figure says
 * so. Before hydration, and without JavaScript, both frames are build-time
 * stills at 720 px.
 */
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  COARSE_POINTER_QUERY,
  StillNote,
  useHydrated,
  useLiveChart,
  useMediaQuery,
} from '../../../demo';
import { type StudioProject, specFor } from '../../../lib/studio-demo';
import { useStageWidth } from '../../landing/publish/stage-width';
import {
  clamp,
  EDGE_PX,
  fitSentence,
  frameFit,
  MEASURED_WIDTH_PX,
  MIN_WIDTH_PX,
  widestPage,
  widthAfterKey,
} from './embed-compare';
import './blog-figure.css';

export type EmbedCompareProps = {
  project: StudioProject;
  /** The two frames as they look at 720 px, drawn at build time: one block that holds both, shown until the live charts draw. */
  children?: ReactNode;
};

/** A no-break space: holds the sentence's line, so the frames do not move when a sentence arrives. */
const NO_SENTENCE = ' ';

/** The drawn height of the SVG in `host`, rounded; 0 before a draw. */
function drawnHeight(host: HTMLElement | null): number {
  return Math.round(host?.getBoundingClientRect().height ?? 0);
}

/** The island. */
export function EmbedCompare({ project, children }: EmbedCompareProps) {
  const hydrated = useHydrated();
  const stage = useRef<HTMLDivElement>(null);
  const available = useStageWidth(stage);
  const edgePx = useMediaQuery(COARSE_POINTER_QUERY, false) ? EDGE_PX.coarse : EDGE_PX.fine;
  const widest = widestPage(available, edgePx);
  const [chosen, setChosen] = useState(MEASURED_WIDTH_PX);
  // A column narrower than the range holds the page at the widest that fits.
  const width = Math.min(chosen, widest);
  const [fixed, setFixed] = useState<{ height: number; measuredAt: number } | null>(null);
  const [naturalHeight, setNaturalHeight] = useState(0);
  const [resizedHeight, setResizedHeight] = useState(0);
  const fixedHost = useRef<HTMLDivElement>(null);
  const resizedHost = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ width: number; x: number } | null>(null);
  const drawnAt = useRef(width);
  drawnAt.current = width;
  // Kept by identity until the width changes: a new spec on every render would redraw on every render.
  const spec = useMemo(
    () => (hydrated ? specFor(project, { width }) : null),
    [hydrated, project, width],
  );
  const options = { label: 'embed compare', waitForEntrance: false };
  const fixedChart = useLiveChart(fixedHost, spec, options);
  const resizedChart = useLiveChart(resizedHost, spec, options);

  // The fixed frame's height is set once, from the chart's first draw.
  useLayoutEffect(() => {
    if (fixedChart.draws === 0) return;
    const height = drawnHeight(fixedHost.current);
    setNaturalHeight(height);
    setFixed((before) => before ?? { height, measuredAt: drawnAt.current });
  }, [fixedChart.draws]);
  useLayoutEffect(() => {
    if (resizedChart.draws > 0) setResizedHeight(drawnHeight(resizedHost.current));
  }, [resizedChart.draws]);

  const showStills = !hydrated || fixedChart.state !== 'drawn' || resizedChart.state !== 'drawn';
  const failed = fixedChart.state === 'failed' || resizedChart.state === 'failed';
  const frameWidth = { '--blog-compare-width': `${width}px` } as CSSProperties;
  const fit = fixed === null ? null : frameFit(naturalHeight, fixed.height);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { width, x: event.clientX };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    if (start)
      setChosen(clamp(Math.round(start.width + event.clientX - start.x), MIN_WIDTH_PX, widest));
  };
  const onPointerUp = () => {
    dragStart.current = null;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = widthAfterKey(event.key, event.shiftKey, width, widest);
    if (next === null) return;
    event.preventDefault();
    setChosen(next);
  };

  return (
    <div className="blog-compare" style={frameWidth}>
      {hydrated && !failed ? (
        <output className="blog-compare-readout">{`Page width, ${width} px`}</output>
      ) : null}
      {showStills ? <div className="blog-compare-stills">{children}</div> : null}
      <div ref={stage} className="blog-compare-stage" data-pending={showStills ? '' : undefined}>
        <div className="blog-compare-sizer">
          <div className="blog-compare-frames">
            <section className="blog-compare-side" aria-label="Fixed-height iframe">
              <h4 className="blog-compare-label">Fixed-height iframe</h4>
              <p className="blog-compare-note">
                {fixed === null
                  ? `Height set once, at ${MEASURED_WIDTH_PX} px wide.`
                  : `Height set once, at ${fixed.measuredAt} px wide: ${fixed.height} px.`}
              </p>
              <fieldset
                className="blog-compare-frame"
                aria-label={`Frame, ${width} px wide`}
                style={fixed === null || showStills ? undefined : { height: `${fixed.height}px` }}
              >
                <div ref={fixedHost} className="blog-compare-host" />
              </fieldset>
              <output className="blog-compare-note">
                {fit && !showStills ? fitSentence(fit) : NO_SENTENCE}
              </output>
            </section>
            <section className="blog-compare-side" aria-label="Iframe resized by the host page">
              <h4 className="blog-compare-label">Iframe resized by the host page</h4>
              <p className="blog-compare-note">
                {resizedHeight > 0 && !showStills
                  ? `Height follows the chart: ${resizedHeight} px.`
                  : 'Height follows the chart.'}
              </p>
              <fieldset className="blog-compare-frame" aria-label={`Frame, ${width} px wide`}>
                <div ref={resizedHost} className="blog-compare-host" />
              </fieldset>
            </section>
          </div>
          {hydrated && !failed ? (
            <div
              role="slider"
              tabIndex={0}
              className="blog-compare-edge"
              aria-label="Page width"
              aria-orientation="horizontal"
              aria-valuemin={MIN_WIDTH_PX}
              aria-valuemax={widest}
              aria-valuenow={width}
              aria-valuetext={`${width} px`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onKeyDown={onKeyDown}
            />
          ) : null}
        </div>
      </div>
      <StillNote failed={failed} />
    </div>
  );
}
