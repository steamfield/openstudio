/**
 * The embed-compare figure's island: the same chart in two frames side by
 * side, at a page width the reader sets with a slider. The left frame is a
 * fixed-height iframe, its height measured once from the chart's first draw at
 * 460 px wide; at any other width the chart inside takes the height it needs
 * and the frame crops it or leaves a gap. The right frame is an iframe the
 * host page resizes to the chart's height at each width. Both are containers
 * standing in for real iframes (the chart draws straight into them), and the
 * figure says so. Before hydration, and without JavaScript, both frames are
 * build-time stills at 460 px.
 */
import {
  type CSSProperties,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StillNote, useHydrated, useLiveChart } from '../../../demo';
import { type StudioProject, specFor } from '../../../lib/studio-demo';
import {
  fitSentence,
  frameFit,
  MAX_WIDTH_PX,
  MEASURED_WIDTH_PX,
  MIN_WIDTH_PX,
  STEP_PX,
} from './embed-compare';
import './blog-figure.css';

export type EmbedCompareProps = {
  project: StudioProject;
  /** The two frames as they look at 460 px, drawn at build time: one block that holds both, shown until the live charts draw. */
  children?: ReactNode;
};

/** A no-break space: holds the sentence's line, so the frames do not move when a sentence arrives. */
const NO_SENTENCE = ' ';

/** The drawn height of the SVG in `host`, rounded; 0 before a draw. */
function drawnHeight(host: HTMLElement | null): number {
  return Math.round(host?.getBoundingClientRect().height ?? 0);
}

/** The island. */
export function EmbedCompare({ project, children }: EmbedCompareProps) {
  const hydrated = useHydrated();
  const [width, setWidth] = useState(MEASURED_WIDTH_PX);
  const [fixedHeight, setFixedHeight] = useState<number | null>(null);
  const [naturalHeight, setNaturalHeight] = useState(0);
  const [resizedHeight, setResizedHeight] = useState(0);
  const fixedHost = useRef<HTMLDivElement>(null);
  const resizedHost = useRef<HTMLDivElement>(null);
  // Kept by identity until the width changes: a new spec on every render would redraw on every render.
  const spec = useMemo(
    () => (hydrated ? specFor(project, { width }) : null),
    [hydrated, project, width],
  );
  const options = { label: 'embed compare', waitForEntrance: false };
  const fixed = useLiveChart(fixedHost, spec, options);
  const resized = useLiveChart(resizedHost, spec, options);

  // The fixed frame's height is set once, from the chart's first draw at the measured width.
  useLayoutEffect(() => {
    if (fixed.draws === 0) return;
    const height = drawnHeight(fixedHost.current);
    setNaturalHeight(height);
    setFixedHeight((before) => before ?? height);
  }, [fixed.draws]);
  useLayoutEffect(() => {
    if (resized.draws > 0) setResizedHeight(drawnHeight(resizedHost.current));
  }, [resized.draws]);

  const showStills = !hydrated || fixed.state !== 'drawn' || resized.state !== 'drawn';
  const failed = fixed.state === 'failed' || resized.state === 'failed';
  const frameWidth = { '--blog-compare-width': `${width}px` } as CSSProperties;
  const fit = fixedHeight === null ? null : frameFit(naturalHeight, fixedHeight);
  return (
    <div className="blog-compare" style={frameWidth}>
      {hydrated && !failed ? (
        <label className="blog-compare-slider">
          <span>Page width</span>
          <input
            type="range"
            min={MIN_WIDTH_PX}
            max={MAX_WIDTH_PX}
            step={STEP_PX}
            value={width}
            onChange={(event) => setWidth(Number(event.target.value))}
          />
          <output className="blog-compare-readout">{`${width} px`}</output>
        </label>
      ) : null}
      {showStills ? <div className="blog-compare-stills">{children}</div> : null}
      <div className="blog-compare-frames" data-pending={showStills ? '' : undefined}>
        <section className="blog-compare-side" aria-label="Fixed-height iframe">
          <h4 className="blog-compare-label">Fixed-height iframe</h4>
          <p className="blog-compare-note">
            {fixedHeight === null
              ? `Height set once, at ${MEASURED_WIDTH_PX} px wide.`
              : `Height set once, at ${MEASURED_WIDTH_PX} px wide: ${fixedHeight} px.`}
          </p>
          <fieldset
            className="blog-compare-frame"
            aria-label={`Frame, ${width} px wide`}
            style={fixedHeight === null || showStills ? undefined : { height: `${fixedHeight}px` }}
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
          <p className="blog-compare-note" aria-hidden="true">
            {NO_SENTENCE}
          </p>
        </section>
      </div>
      <StillNote failed={failed} />
    </div>
  );
}
