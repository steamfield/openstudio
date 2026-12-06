/**
 * The publish section's island: the chart in a preview frame at Phone, Tablet
 * or Desktop width, or any width between Phone and the column's, set by
 * dragging the frame's right edge (a slider, so the keyboard moves it too).
 * OpenChart lays the chart out again at each width.
 *
 * With motion on, the travelling arrow plays the presets once the frame
 * is half in view, dragging the edge where there is room. With a draggable
 * edge the run finishes at Desktop; without an edge it finishes at the resting
 * preset. Gaining or losing the edge ends a run and rebuilds its player for
 * the column. Reduced motion rests at the widest preset that fits the column.
 *
 * Server render, before hydration and without JavaScript: the static Desktop
 * SVG (children) on a wide layout or the Phone drawing while stacked. An inert
 * toolbar fills the stacked controls until the player is live or motion fails
 * to load. If the live chart fails to draw, the still stays and the toggle and
 * edge go, since they could change nothing.
 */
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { publishScript } from '../../../landing/publish';
import { type StudioProject, specFor } from '../../../lib/studio-demo';
import {
  COARSE_POINTER_QUERY,
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  useDemoPointer,
  watchReaderInput,
} from '../../shared/demo-pointer';
import { StillNote } from '../../shared/StillNote';
import { useHydrated } from '../../shared/use-hydrated';
import { useLiveChart } from '../../shared/use-live-chart';
import { STACKED_QUERY, useMediaQuery } from '../../shared/use-media-query';
import {
  FRAME_BORDER_PX,
  fitZoom,
  reservedHeight,
  type StageWidth,
  useStageWidth,
  widestFitting,
} from './stage-width';

/** One width the toggle offers, from core's `SIZE_PRESETS`, with the chart's height there. */
export type FrameWidth = StageWidth & { id: string; label: string };

/** The chart, width presets and accessible labels for one publish frame. */
export type PublishFrameProps = {
  project: StudioProject;
  /** The widths, narrowest first, as the editor's Size control lists them. */
  widths: FrameWidth[];
  /** The toggle's accessible name. */
  groupLabel: string;
  /** The frame's accessible name. */
  frameLabel: string;
  /** The edge's accessible name. */
  resizeLabel: string;
  /** What the readout calls a width that is none of the presets. */
  customLabel: string;
  /** The static SVG at the widest width. */
  children?: ReactNode;
  /** The tightly fitted Phone drawing for stacked layouts. */
  phone?: ReactNode;
};

/** The room the frame's draggable edge takes beside it, in px: 44 where the pointer is a finger (publish.css). */
const EDGE_PX = { fine: 16, coarse: 44 };
/** The least travel that earns the edge its room; a narrower column (a phone) has no edge. */
const MIN_EDGE_TRAVEL_PX = 80;
/** How far one arrow key press moves the edge; with Shift, five times that. */
const KEY_STEP_PX = 10;

/** `value` held between `min` and `max`. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * The frame, its width toggle, readout and edge, and the live chart.
 * @throws {Error} No preview widths were supplied.
 */
export function PublishFrame({
  project,
  widths,
  groupLabel,
  frameLabel,
  resizeLabel,
  customLabel,
  children,
  phone,
}: PublishFrameProps) {
  const hydrated = useHydrated();
  const stacked = useMediaQuery(STACKED_QUERY, false);
  const radioName = useId();
  const frame = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const narrowest = widths[0];
  if (!narrowest) throw new Error('PublishFrame needs at least one width.');
  // The width the reader or the script set, or null to rest at the widest that fits.
  const [chosen, setChosen] = useState<number | null>(null);
  const available = useStageWidth(stage);
  const edgePx = useMediaQuery(COARSE_POINTER_QUERY, false) ? EDGE_PX.coarse : EDGE_PX.fine;
  const largest = widths.at(-1) ?? narrowest;
  // The edge drags between Phone and the widest frame the column shows unscaled beside it, at most Desktop.
  const widest =
    available === null
      ? narrowest.width
      : clamp(available - edgePx - FRAME_BORDER_PX, narrowest.width, largest.width);
  const edge = hydrated && widest - narrowest.width >= MIN_EDGE_TRAVEL_PX;
  // The edge sits beside the frame, so the frame has the stage less the edge.
  const room = available === null ? null : available - (edge ? edgePx : 0);
  const resting = room === null ? largest : widestFitting(widths, room);
  const endWidth = edge ? largest.width : resting.width;
  const endLabel = widths.find((option) => option.width === endWidth)?.label ?? largest.label;
  const width = chosen ?? resting.width;
  const preset = widths.find((option) => option.width === width);
  const zoom = fitZoom(width, room);
  const heightStyle: CSSProperties & {
    '--publish-phone-height': string;
    '--publish-phone-width': string;
    '--publish-reserved-height': string;
  } = {
    '--publish-phone-height': `${narrowest.height}px`,
    '--publish-phone-width': `${narrowest.width + FRAME_BORDER_PX}px`,
    '--publish-reserved-height': `max(${widths
      .map(
        ({ width, height }) =>
          `min(${height + FRAME_BORDER_PX}px, calc(100cqi * ${(height + FRAME_BORDER_PX) / (width + FRAME_BORDER_PX)}))`,
      )
      .join(', ')})`,
  };
  // A frame wider than the stacked column is shown zoomed out, at the height the chart takes at that
  // width. Phone keeps the server's height where a narrow column zooms it slightly.
  const scaled = zoom < 1 && width > narrowest.width;
  const scaledHeight = stacked && scaled ? preset?.height : undefined;
  const spec = useMemo(() => {
    const sized = specFor(project, { width, ...(stacked ? { chromeLayout: 'subtract' } : {}) });
    // The chart measures its host after the zoom, so a zoomed frame states its height in the spec.
    return scaledHeight === undefined || 'type' in sized
      ? sized
      : { ...sized, height: scaledHeight };
  }, [project, width, stacked, scaledHeight]);
  const live = useLiveChart(host, spec, { label: 'publish' });
  const showFallback = !hydrated || live.state !== 'drawn';
  const controls = hydrated && live.state !== 'failed';
  // The width the edge stood at when a drag began, on screen.
  const dragStart = useRef<{ width: number; x: number } | null>(null);

  /** The frame's width as it stands on screen: a zoomed Desktop drags from the column's edge. */
  const shownWidth = () => clamp(Math.round(width * zoom), narrowest.width, widest);
  const dragTo = (offset: number) => {
    const start = dragStart.current;
    if (start) setChosen(clamp(Math.round(start.width + offset), narrowest.width, widest));
  };

  // Hold the player until its script matches the measured column's edge.
  const [scriptEdge, setScriptEdge] = useState<boolean | null>(null);
  useEffect(() => {
    if (available !== null && scriptEdge !== edge) setScriptEdge(edge);
  }, [available, edge, scriptEdge]);
  const readerOwned = useRef(false);
  useLayoutEffect(() => {
    const root = frame.current;
    if (root)
      return watchReaderInput(root, () => {
        readerOwned.current = true;
      });
  }, []);

  const handlers: DemoHandlers = {
    reset: () => {
      readerOwned.current = false;
      dragStart.current = null;
      setChosen(stacked ? narrowest.width : largest.width);
    },
    showEnd: () => {
      dragStart.current = null;
      setChosen(endWidth);
    },
    drag: ({ x, complete }) => {
      dragStart.current ??= { width: shownWidth(), x: 0 };
      dragTo(x);
      if (complete) dragStart.current = null;
    },
    settle: live.settle,
  };
  const player = useDemoPointer(frame, publishScript(scriptEdge ?? false, endLabel), handlers, {
    label: 'publish',
    dock: { stageRef: stage, docked: scriptEdge === null || scriptEdge !== edge ? null : false },
  });
  // Rebuilding a completed player leaves its width untouched. Follow the column's
  // end state unless the reader has taken over.
  useEffect(() => {
    if (player.status === 'done' && !readerOwned.current) setChosen(endWidth);
  }, [player.status, endWidth]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    readerOwned.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { width: shownWidth(), x: event.clientX };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    if (start) dragTo(event.clientX - start.x);
  };
  const onPointerUp = () => {
    dragStart.current = null;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    readerOwned.current = true;
    const step = event.shiftKey ? KEY_STEP_PX * 5 : KEY_STEP_PX;
    const next: Record<string, number> = {
      ArrowLeft: shownWidth() - step,
      ArrowDown: shownWidth() - step,
      ArrowRight: shownWidth() + step,
      ArrowUp: shownWidth() + step,
      Home: narrowest.width,
      End: widest,
    };
    const to = next[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setChosen(clamp(to, narrowest.width, widest));
  };

  const toolbarShell = player.unavailable ? null : (
    <div className="publish-toolbar publish-toolbar-reserve" aria-hidden="true" inert>
      <div className="publish-widths">
        {widths.map((option) => (
          <span key={option.id} className="publish-width">
            {option.label}
          </span>
        ))}
      </div>
      <div className="publish-actions">
        <p className="publish-readout">{`${narrowest.label}, ${narrowest.width} px wide`}</p>
        <button
          type="button"
          className="btn btn-sm demo-control publish-control-shell"
          tabIndex={-1}
          disabled
        >
          Play
        </button>
      </div>
    </div>
  );

  return (
    <section
      ref={frame}
      className="publish-frame"
      aria-label={frameLabel}
      style={heightStyle}
      data-measured={available === null ? undefined : ''}
    >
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
                  checked={option.width === width}
                  onChange={() => setChosen(option.width)}
                />
                {option.label}
              </label>
            ))}
          </div>
          <div className="publish-actions">
            <p className="publish-readout">{`${preset?.label ?? customLabel}, ${width} px wide`}</p>
            <DemoControl player={player} />
            {player.status === 'still' && !player.unavailable ? (
              <button
                type="button"
                className="btn btn-sm demo-control publish-control-shell"
                aria-hidden="true"
                tabIndex={-1}
                disabled
              >
                Play
              </button>
            ) : null}
          </div>
        </div>
      ) : !hydrated ? (
        toolbarShell
      ) : null}
      {controls && available === null ? toolbarShell : null}
      <div
        ref={stage}
        className="publish-stage"
        data-scaled={scaled ? '' : undefined}
        style={
          hydrated && !stacked ? { minHeight: `${reservedHeight(widths, room)}px` } : undefined
        }
      >
        {showFallback ? (
          <>
            <div className="publish-fallback publish-fallback-wide">{children}</div>
            <div className="publish-fallback publish-fallback-phone">{phone ?? children}</div>
          </>
        ) : null}
        <div className="publish-sizer" data-drawn={showFallback ? undefined : ''}>
          <div className="publish-device" style={{ width: `${width}px`, zoom }}>
            <div ref={host} className="publish-chart" />
          </div>
          {controls && edge ? (
            <div
              role="slider"
              tabIndex={0}
              className="publish-edge"
              aria-label={resizeLabel}
              aria-orientation="horizontal"
              aria-valuemin={narrowest.width}
              aria-valuemax={widest}
              aria-valuenow={shownWidth()}
              aria-valuetext={`${shownWidth()} px`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onKeyDown={onKeyDown}
            />
          ) : null}
        </div>
      </div>
      <StillNote failed={live.state === 'failed'} />
      <DemoPointer player={player} />
    </section>
  );
}
