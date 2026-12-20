/** The chart canvas, preview controls and observation details. */
import type { ReaderSelection } from '@opendata-ai/openchart-core';
import { needsGeography } from '@openstudio/core/geography/reference';
import { type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import { darkModeOf } from '@openstudio/core/theme/dark-mode';
import { type JSX, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useOpeningStep } from '../app/Opening';
import { classes } from '../ui';
import { CanvasToolbar } from './CanvasToolbar';
import { NoDataScreen } from './canvas/NoDataScreen';
import { ObservationDetails } from './canvas/ObservationDetails';
import { Preview } from './canvas/Preview';
import { RenderErrorNotice } from './canvas/RenderErrorNotice';
import { RepeatsBanner } from './canvas/RepeatsBanner';
import { ResizeHandles } from './canvas/ResizeHandles';
import { useCanvasEdit, useCanvasParts } from './canvas/useCanvasParts';
import { useRevealInView } from './canvas/useRevealInView';
import { steppedZoom, ZOOM_LEVELS, ZoomControl } from './canvas/ZoomControl';
import { useEditor } from './EditorProvider';
import { SocialCanvas } from './SocialCanvas';
import { EMPTY_SELECTION } from './state/selection';
import { canvasInteraction } from './state/selectors';
import type { TableColumnSelection } from './state/state';
import { selectedColumnIndex } from './state/table-column-selection';

/**
 * The canvas: its toolbar over a `panel` desk that holds the paper with the
 * chart, the editing hint and the observation details. Shown, it is the page's
 * `main` landmark. It stays mounted in every step; hidden, it keeps its column
 * width but takes no height, no pointer and no focus, and gives up the `main`
 * role, so the chart keeps its element and geometry. Revealed by a step change,
 * it scrolls back into view if the page was left scrolled past it.
 * While hidden the chart does no work: a chart opened on the Data step mounts
 * its Preview only when the canvas is first shown, and a shown chart keeps the
 * spec it last drew until the canvas is shown again, so editing or scrolling
 * the Data grid never waits on the chart. Once mounted, the Preview is never
 * unmounted: with no data it is hidden under the no-data screen, and when it
 * cannot draw, the render-error notice sits above it.
 * Closing the observation details clears the pins and moves focus to the paper,
 * since the Close button that held it unmounts.
 * On the Visualize step a table's header labels select their column: the press opens that
 * column's settings on the Refine tab, and the list's selection marks the header in turn.
 */

/** Props for {@link Canvas}. */
export interface CanvasProps {
  /** Hides the canvas without unmounting the chart, so its geometry and state survive. */
  isHidden: boolean;
  /** The shell grid's 1-based column for the desk, between the docked panels. */
  column: number;
}

/** The canvas sits in row 3, in the column the shell gives it. */
const CANVAS_CLASSES = 'min-w-0 row-start-3 grid min-h-0 grid-rows-[auto_minmax(0,1fr)]';
const HIDDEN_CLASSES = 'invisible pointer-events-none h-0 overflow-hidden';
/**
 * Rows keep their content height. The desk's padding leaves room beyond the scaled paper
 * and its screen-size handles; notices stay in the desk-width grid track.
 */
const DESK_CLASSES =
  'grid grid-cols-[minmax(0,1fr)] min-w-0 auto-rows-max content-start gap-4 bg-panel overflow-auto [scrollbar-gutter:stable] pt-6 pb-16';
/** The hairline is a ring, which takes no layout width, so the chart gets the whole preview width. */
const PAPER_CLASSES =
  'relative min-w-0 origin-top-left bg-canvas ring-1 ring-line focus-visible:focus-ring';
/** Without data the chart keeps its element but takes no room, no pointer and no focus. */
const NO_DATA_PREVIEW_CLASSES = 'invisible h-0 overflow-hidden';

/** What sits above the chart on the paper: the no-data screen or the render failure, if either. */
function PaperState(): JSX.Element | null {
  const { state, hasData } = useEditor();
  if (!hasData) return <NoDataScreen />;
  if (state.renderError !== null) return <RenderErrorNotice message={state.renderError} />;
  return null;
}

/**
 * `value` while the canvas is shown; while it is hidden, the value it had when last shown, or
 * undefined when it has not been shown yet.
 */
function useShownValue<T>(value: T, isHidden: boolean): T | undefined {
  const [shown, setShown] = useState<{ value: T } | undefined>(isHidden ? undefined : { value });
  if (!isHidden && shown?.value !== value) setShown({ value });
  return isHidden ? shown?.value : value;
}

/** What the Preview needs to select table columns from their headers. */
interface ColumnSelect {
  selectColumns: boolean;
  selectedColumn: TableColumnSelection | null;
  onColumnSelect: (selection: TableColumnSelection | null, pointer?: boolean) => void;
}

/**
 * Column selection for the drawn `spec`: on while the canvas was last shown on Visualize, the
 * open column resolved in `spec`, and a press that opens it on the Refine tab.
 */
function useColumnSelect(spec: SupportedSpec, isHidden: boolean): ColumnSelect {
  const { state, dispatch, route, navigate } = useEditor();
  const selectColumns = useShownValue(route.name === 'visualize', isHidden) ?? false;
  const table = tableOf(spec);
  const index = table ? selectedColumnIndex(table, state.tableColumn) : null;
  const selectedColumn =
    index === null || !state.tableColumn ? null : { field: state.tableColumn.field, index };
  const onColumnSelect = (selection: TableColumnSelection | null, pointer?: boolean): void => {
    const changed =
      selection?.field !== selectedColumn?.field || selection?.index !== selectedColumn?.index;
    dispatch({
      type: 'tableColumnSelected',
      selection,
      field: pointer && changed ? 'Column heading' : undefined,
    });
    if (selection && route.name === 'visualize' && route.tab !== 'refine')
      navigate({ name: 'visualize', tab: 'refine' });
  };
  return { selectColumns, selectedColumn, onColumnSelect };
}

interface PaperProps {
  paperRef: RefObject<HTMLElement | null>;
  deskRef: RefObject<HTMLElement | null>;
  onDraftHeight(height: number | undefined): void;
  onDragLevel(level: number | null): void;
  isHidden: boolean;
  onInspect: (selection: ReaderSelection) => void;
  draftHeight: number | undefined;
  scale: number;
}

/** The paper: the chart at the preview width, as the reader will see it. */
function Paper({
  paperRef,
  deskRef,
  onDraftHeight,
  onDragLevel,
  isHidden,
  onInspect,
  draftHeight,
  scale,
}: PaperProps): JSX.Element {
  const {
    state,
    dispatch,
    spec: currentSpec,
    previewSpec: currentPreview,
    previewRef,
    hasData,
    route,
  } = useEditor();
  useEffect(() => {
    const paper = paperRef.current;
    if (!paper || isHidden) return;
    let frame: number | null = null;
    let width = 0;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width <= 0) return;
      width = Math.round(entry.contentRect.width);
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        dispatch({ type: 'previewWidthChanged', width });
      });
    });
    observer.observe(paper);
    return () => {
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [paperRef, isHidden, dispatch]);
  const waitingFor = needsGeography(state.history.present);
  // Data intentionally has no renderer. A notice is also a complete first view.
  const [awaitingDraw, setAwaitingDraw] = useState(!isHidden && hasData && !waitingFor);
  useOpeningStep(awaitingDraw && !isHidden && hasData && !waitingFor);
  const shownSpec = useShownValue(currentSpec, isHidden);
  const shownPreview = useShownValue(currentPreview, isHidden);
  const darkMode = useShownValue(darkModeOf(state.history.present), isHidden) ?? 'off';
  const spec = shownSpec ?? currentSpec;
  const previewSpec = shownPreview ?? currentPreview;
  const interaction =
    useShownValue(canvasInteraction(route, previewSpec, spec), isHidden) ?? 'read';
  useEffect(() => {
    // Data keeps the hidden renderer in its last mode, but must release its armed tool.
    if (route.name !== 'visualize' || route.tab !== 'annotate')
      previewRef.current?.setPlacementTool(null);
  }, [route, previewRef]);
  const edit = useCanvasEdit(spec);
  const parts = useCanvasParts(spec, previewSpec);
  const columnSelect = useColumnSelect(spec, isHidden);
  return (
    <section
      ref={paperRef}
      aria-label="Chart preview"
      tabIndex={-1}
      className={PAPER_CLASSES}
      style={{ width: state.width, transform: `scale(${scale})` }}
    >
      <PaperState />
      <div inert={!hasData} className={hasData ? undefined : NO_DATA_PREVIEW_CLASSES}>
        {shownPreview && (
          <Preview
            ref={previewRef}
            interaction={interaction}
            onPlacementToolChange={(tool) => dispatch({ type: 'placementToolChanged', tool })}
            onReview={(diagnostics) => dispatch({ type: 'diagnosticsChanged', diagnostics })}
            spec={previewSpec}
            draftHeight={draftHeight}
            waitingFor={waitingFor}
            onReady={awaitingDraw ? () => setAwaitingDraw(false) : undefined}
            darkMode={darkMode}
            editSource={spec}
            replay={state.replay}
            onEdit={edit}
            onInspect={onInspect}
            onError={(message) => {
              if (message) setAwaitingDraw(false);
              dispatch(message ? { type: 'renderFailed', message } : { type: 'renderRecovered' });
            }}
            {...columnSelect}
            {...parts}
          />
        )}
      </div>
      {!isHidden && route.name === 'visualize' && (
        <ResizeHandles
          paperRef={paperRef}
          deskRef={deskRef}
          scale={scale}
          onDraftHeight={onDraftHeight}
          onDragLevel={onDragLevel}
        />
      )}
    </section>
  );
}

/**
 * The reader's previewed or pinned observation. It lives here rather than in the editor state, so
 * a hover re-renders the canvas alone. It clears whenever `resets` changes.
 */
function useReaderSelection(resets: number): {
  current: ReaderSelection;
  set: (selection: ReaderSelection) => void;
} {
  const [held, setHeld] = useState({ resets, selection: EMPTY_SELECTION });
  const current = held.resets === resets ? held.selection : EMPTY_SELECTION;
  return { current, set: (selection) => setHeld({ resets, selection }) };
}

/** The desk with its toolbar, the paper holding the chart, and the observation details. @throws Never. */
export function Canvas({ isHidden, column }: CanvasProps): JSX.Element {
  const { state, spec, previewSpec, route, previewRef, dispatch, hasData } = useEditor();
  const social = state.social.enabled;
  const canvasRef = useRef<HTMLElement>(null);
  const paperRef = useRef<HTMLElement>(null);
  const deskRef = useRef<HTMLElement>(null);
  const selection = useReaderSelection(state.selectionResets);
  const [draftHeight, setDraftHeight] = useState<number>();
  const [paperHeight, setPaperHeight] = useState(0);
  const [fitLevel, setFitLevel] = useState(100);
  const [dragLevel, setDragLevel] = useState<number | null>(null);
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  const pointerInside = useRef(false);
  const wheelGesture = useRef({ pixels: 0, direction: 0, time: 0 });
  const pan = useRef<{ id: number; x: number; y: number; left: number; top: number } | null>(null);
  const anchor = useRef<{ x: number; y: number; clientX: number; clientY: number } | null>(null);
  // Fit keeps following geometry behind the drag, but the paper holds the starting scale
  // until release or cancellation so its handle continues to follow the pointer.
  const level = dragLevel ?? (state.zoom.fit ? fitLevel : state.zoom.level);
  const scale = level / 100;
  useLayoutEffect(() => {
    const desk = deskRef.current;
    const paper = paperRef.current;
    if (!desk || !paper || isHidden) return;
    const measure = () => {
      if (desk.clientWidth <= 0 || desk.clientHeight <= 0) return;
      setPaperHeight(paper.offsetHeight);
      const padding = getComputedStyle(desk);
      const available =
        desk.clientWidth -
        Number.parseFloat(padding.paddingLeft) -
        Number.parseFloat(padding.paddingRight);
      setFitLevel(
        [...ZOOM_LEVELS]
          .reverse()
          .find((value) => value <= 100 && (state.width * value) / 100 <= available) ?? 25,
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(desk);
    observer.observe(paper);
    measure();
    return () => observer.disconnect();
  }, [isHidden, state.width]);
  useLayoutEffect(() => {
    const desk = deskRef.current;
    const paper = paperRef.current;
    const point = anchor.current;
    anchor.current = null;
    if (!desk || !paper || !point) return;
    const rect = paper.getBoundingClientRect();
    desk.scrollLeft += rect.left + point.x * scale - point.clientX;
    desk.scrollTop += rect.top + point.y * scale - point.clientY;
  }, [scale]);
  useEffect(() => {
    const desk = deskRef.current;
    if (!desk || isHidden || social) {
      pointerInside.current = false;
      setSpace(false);
      setPanning(false);
      pan.current = null;
      return;
    }
    const surface = desk.parentElement ?? desk;
    const setLevel = (next: number) =>
      dispatch({ type: 'zoomChanged', zoom: { fit: false, level: next } });
    const wheel = (event: WheelEvent) => {
      if ((!event.ctrlKey && !event.metaKey) || !event.deltaY) return;
      // Maps own their wheel and pinch, including the engine's map-zoom policy.
      if (event.target instanceof Element && event.target.closest('[data-kind="map"]')) return;
      event.preventDefault();
      const direction = event.deltaY < 0 ? 1 : -1;
      const gesture = wheelGesture.current;
      if (direction !== gesture.direction || event.timeStamp - gesture.time >= 200)
        gesture.pixels = 0;
      gesture.direction = direction;
      gesture.time = event.timeStamp;
      const pixels =
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? desk.clientHeight : 1);
      gesture.pixels += pixels;
      const steps = Math.min(
        ZOOM_LEVELS.length,
        // Line and page deltas come only from notched wheels, so each one is at least a step.
        event.deltaMode !== 0 || Math.abs(pixels) >= 100
          ? Math.max(1, Math.ceil(Math.abs(pixels) / 100))
          : Math.floor(Math.abs(gesture.pixels) / 50),
      );
      gesture.pixels %= 50;
      let next = level;
      for (let i = 0; i < steps; i++) next = steppedZoom(next, direction);
      if (next === level) return;
      const rect = paperRef.current?.getBoundingClientRect();
      if (rect)
        anchor.current = {
          x: (event.clientX - rect.left) / scale,
          y: (event.clientY - rect.top) / scale,
          clientX: event.clientX,
          clientY: event.clientY,
        };
      setLevel(next);
    };
    const keyDown = (event: KeyboardEvent) => {
      const focused = document.activeElement;
      const inDesk = pointerInside.current || (focused !== null && surface.contains(focused));
      if ((event.ctrlKey || event.metaKey) && inDesk) {
        if (event.key === '0') {
          event.preventDefault();
          setLevel(100);
        } else if (event.key === '=' || event.key === '+' || event.key === '-') {
          event.preventDefault();
          setLevel(steppedZoom(level, event.key === '-' ? -1 : 1));
        }
      }
      if (
        event.code !== 'Space' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        !inDesk ||
        event.defaultPrevented ||
        (focused !== document.body && focused !== desk && focused !== canvasRef.current)
      )
        return;
      event.preventDefault();
      setSpace(true);
    };
    const release = () => {
      setSpace(false);
      setPanning(false);
      pan.current = null;
    };
    const keyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') release();
    };
    surface.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', release);
    return () => {
      surface.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', release);
    };
  }, [dispatch, isHidden, level, scale, social]);
  useRevealInView(canvasRef, isHidden || social);
  const closeObservationDetails = (): void => {
    previewRef.current?.clearSelection();
    paperRef.current?.focus();
  };
  return (
    // The role changes instead of the element, which would remount the chart.
    <section
      ref={canvasRef}
      aria-label="Canvas"
      role={isHidden ? undefined : 'main'}
      inert={isHidden}
      style={{ gridColumn: column }}
      className={classes(CANVAS_CLASSES, isHidden && HIDDEN_CLASSES)}
    >
      <CanvasToolbar draftHeight={draftHeight} />
      <div
        className={classes(
          'relative min-h-0 min-w-0 row-start-2 col-start-1',
          social && 'invisible pointer-events-none',
        )}
        inert={social}
        onPointerEnter={() => {
          pointerInside.current = true;
        }}
        onPointerLeave={() => {
          pointerInside.current = false;
        }}
      >
        <section
          ref={deskRef}
          aria-label="Chart desk"
          tabIndex={-1}
          className={classes(
            DESK_CLASSES,
            'h-full px-6',
            space && (panning ? 'cursor-grabbing' : 'cursor-grab'),
          )}
          onPointerDownCapture={(event) => {
            if (!space || event.button !== 0) return;
            event.stopPropagation();
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            pan.current = {
              id: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              left: event.currentTarget.scrollLeft,
              top: event.currentTarget.scrollTop,
            };
            setPanning(true);
          }}
          onPointerMove={(event) => {
            const current = pan.current;
            if (!current || current.id !== event.pointerId) return;
            event.currentTarget.scrollLeft = current.left + current.x - event.clientX;
            event.currentTarget.scrollTop = current.top + current.y - event.clientY;
          }}
          onPointerUp={() => {
            pan.current = null;
            setPanning(false);
          }}
          onLostPointerCapture={() => {
            pan.current = null;
            setPanning(false);
          }}
          onPointerCancel={() => {
            pan.current = null;
            setPanning(false);
          }}
        >
          <div className="min-w-0 empty:hidden">
            <RepeatsBanner />
          </div>
          <div className="w-max min-w-full">
            <div
              className="relative mx-auto"
              style={{ width: state.width * scale, height: paperHeight * scale }}
            >
              <div
                className={classes(
                  'absolute inset-y-0 -inset-x-6 px-6',
                  space && '[&_*]:pointer-events-none',
                )}
              >
                <Paper
                  paperRef={paperRef}
                  deskRef={deskRef}
                  onDraftHeight={setDraftHeight}
                  onDragLevel={setDragLevel}
                  isHidden={isHidden}
                  onInspect={selection.set}
                  draftHeight={draftHeight}
                  scale={scale}
                />
              </div>
            </div>
          </div>
          {hasData && canvasInteraction(route, previewSpec, spec) === 'read' && (
            <div className="min-w-0">
              <ObservationDetails
                selection={selection.current}
                spec={spec}
                onClose={closeObservationDetails}
              />
            </div>
          )}
        </section>
        <ZoomControl
          level={level}
          onLevel={(next) => dispatch({ type: 'zoomChanged', zoom: { fit: false, level: next } })}
          onFit={() => dispatch({ type: 'zoomChanged', zoom: { fit: true } })}
        />
      </div>
      {social && !isHidden && (
        <div className="col-start-1 row-start-2 grid min-h-0 min-w-0">
          <SocialCanvas key={state.social.activeId} />
        </div>
      )}
    </section>
  );
}
