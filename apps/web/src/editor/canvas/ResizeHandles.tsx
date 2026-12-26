/** Paper edges resize the preview width and commit a saved height once on release. */
import { CHART_HEIGHT_RANGE, minimumHeight } from '@openstudio/core/operations/layout';
import { chartOf } from '@openstudio/core/spec-kind';
import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { startingChartWidth } from '../../store/folder-settings';
import { classes } from '../../ui';
import { useEditor } from '../EditorProvider';
import { PREVIEW_WIDTH_RANGE } from '../state/state';

type Edge = 'width' | 'height' | 'both';
interface Drag {
  pointerId: number;
  target: HTMLElement;
  edge: Edge;
  x: number;
  y: number;
  startWidth: number;
  startHeight: number;
  width: number;
  height: number;
  available: number;
  scale: number;
}
const HEIGHT_KEYS = 'canvas-height';
const clamp = (value: number, min: number, max: number) =>
  Math.round(Math.max(min, Math.min(max, value)));

/** The paper's hit areas live beside the renderer, so updates keep chart selection. */
export function ResizeHandles({
  paperRef,
  deskRef,
  onDraftHeight,
  onDragLevel,
  scale,
}: {
  paperRef: RefObject<HTMLElement | null>;
  deskRef: RefObject<HTMLElement | null>;
  onDraftHeight(height: number | undefined): void;
  onDragLevel(level: number | null): void;
  scale: number;
}) {
  const { state, spec, isTable, dispatch, apply, applyLive, closeEditGroup } = useEditor();
  const minHeight = minimumHeight(chartOf(spec));
  const savedHeight = 'height' in spec ? spec.height : undefined;
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const [cornerHovered, setCornerHovered] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const drag = useRef<Drag | null>(null);
  const frame = useRef<number | null>(null);
  const latest = useRef({ dispatch, onDraftHeight, onDragLevel, closeEditGroup });
  latest.current = { dispatch, onDraftHeight, onDragLevel, closeEditGroup };
  useEffect(() => {
    const paper = paperRef.current;
    if (!paper) return;
    const observer = new ResizeObserver(() => setMeasuredHeight(paper.offsetHeight));
    observer.observe(paper);
    setMeasuredHeight(paper.offsetHeight);
    return () => observer.disconnect();
  }, [paperRef]);

  const clear = useCallback(() => {
    const current = drag.current;
    drag.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    onDraftHeight(undefined);
    onDragLevel(null);
    setSize(null);
    if (current?.target.hasPointerCapture(current.pointerId))
      current.target.releasePointerCapture(current.pointerId);
    return current;
  }, [onDraftHeight, onDragLevel]);
  const cancel = useCallback(() => {
    const current = clear();
    if (current && current.edge !== 'height')
      dispatch({ type: 'widthChanged', width: current.startWidth });
  }, [clear, dispatch]);
  // History changes include undo, redo and a chart changed outside this tab. A draft is never
  // applied to that new project. Our own pointer commit clears the drag before changing history.
  const project = state.history.present;
  const previousProject = useRef(project);
  useEffect(() => {
    if (previousProject.current !== project) cancel();
    previousProject.current = project;
  }, [project, cancel]);
  useEffect(() => {
    if (!size) return;
    const cancelOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    };
    window.addEventListener('keydown', cancelOnEscape, true);
    return () => window.removeEventListener('keydown', cancelOnEscape, true);
  }, [size, cancel]);
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      const current = drag.current;
      if (current && current.edge !== 'height')
        latest.current.dispatch({ type: 'widthChanged', width: current.startWidth });
      latest.current.onDraftHeight(undefined);
      latest.current.onDragLevel(null);
      latest.current.closeEditGroup(HEIGHT_KEYS);
    },
    [],
  );

  const start = (event: PointerEvent<HTMLElement>, edge: Edge) => {
    if (event.button !== 0 || drag.current || state.access === 'viewer') return;
    const paper = paperRef.current;
    const desk = deskRef.current;
    if (!paper || !desk) return;
    event.preventDefault();
    if (edge !== 'both') event.currentTarget.focus({ preventScroll: true });
    closeEditGroup(HEIGHT_KEYS);
    event.currentTarget.setPointerCapture(event.pointerId);
    const padding = getComputedStyle(desk);
    // A saved height is OpenChart's budget, which a 'grow' layout or a note band draws past,
    // so a drag moves the saved value; Auto starts from the drawn height.
    const startHeight = savedHeight ?? paper.offsetHeight;
    drag.current = {
      pointerId: event.pointerId,
      target: event.currentTarget,
      edge,
      x: event.clientX,
      y: event.clientY,
      scale,
      startWidth: state.width,
      startHeight,
      width: state.width,
      height: startHeight,
      available:
        desk.clientWidth -
        Number.parseFloat(padding.paddingLeft) -
        Number.parseFloat(padding.paddingRight),
    };
    onDragLevel(scale * 100);
    setSize({ width: state.width, height: startHeight });
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const snap = (value: number) => (event.shiftKey ? Math.round(value / 10) * 10 : value);
    if (current.edge !== 'height') {
      const { available, startWidth } = current;
      // The right edge moves at half speed until the centred paper fills the desk. Past that
      // point its left edge stays at the desk padding and the right edge moves one-for-one.
      const scaledWidth = startWidth * current.scale;
      const startEdge = scaledWidth < available ? (available + scaledWidth) / 2 : scaledWidth;
      const edge = startEdge + event.clientX - current.x;
      current.width = clamp(
        snap((edge < available ? edge * 2 - available : edge) / current.scale),
        PREVIEW_WIDTH_RANGE.min,
        PREVIEW_WIDTH_RANGE.max,
      );
      dispatch({ type: 'widthChanged', width: current.width });
    }
    if (current.edge !== 'width')
      current.height = clamp(
        snap(current.startHeight + (event.clientY - current.y) / current.scale),
        minHeight,
        CHART_HEIGHT_RANGE.max,
      );
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (drag.current !== current) return;
      if (current.edge !== 'width') onDraftHeight(current.height);
      setSize({ width: current.width, height: current.height });
    });
  };
  // Resizing from a handle takes the zoom over from Fit width, so the paper keeps the level it
  // was resized at instead of zooming out under the author; the desk scrolls instead.
  const keepZoom = (level: number) => {
    if (state.zoom.fit) dispatch({ type: 'zoomChanged', zoom: { fit: false, level } });
  };
  // Scrolls the desk sideways only, so the moved edge stays in view once the new width draws.
  const revealEdge = (handle: HTMLElement) =>
    requestAnimationFrame(() => {
      const desk = deskRef.current;
      if (!desk) return;
      const view = desk.getBoundingClientRect();
      const edge = handle.getBoundingClientRect();
      const right =
        view.left + desk.clientWidth - Number.parseFloat(getComputedStyle(desk).paddingRight);
      if (edge.right > right) desk.scrollLeft += edge.right - right;
      else if (edge.left < view.left) desk.scrollLeft -= view.left - edge.left;
    });
  const finish = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerId !== drag.current?.pointerId) return;
    const current = clear();
    if (current && current.edge !== 'height' && current.width !== current.startWidth) {
      keepZoom(Math.round(current.scale * 100));
      revealEdge(current.target);
    }
    if (current && current.edge !== 'width' && current.height !== current.startHeight)
      apply({ name: 'layout.setHeight', input: { height: current.height } });
  };
  const reset = (edge: Edge) => {
    closeEditGroup(HEIGHT_KEYS);
    if (edge === 'width') dispatch({ type: 'widthChanged', width: startingChartWidth() });
    else apply({ name: 'layout.setHeight', input: { height: null } });
  };
  const key = (event: KeyboardEvent<HTMLElement>, edge: 'width' | 'height') => {
    if (event.key === 'Enter') {
      event.preventDefault();
      reset(edge);
      return;
    }
    const value =
      edge === 'width'
        ? state.width
        : (savedHeight ?? paperRef.current?.offsetHeight ?? measuredHeight);
    const min = edge === 'width' ? PREVIEW_WIDTH_RANGE.min : minHeight;
    const max = edge === 'width' ? PREVIEW_WIDTH_RANGE.max : CHART_HEIGHT_RANGE.max;
    const step = event.shiftKey ? 64 : 16;
    let next: number;
    if (event.key === 'Home') next = min;
    else if (event.key === 'End') next = max;
    else if (event.key === (edge === 'width' ? 'ArrowLeft' : 'ArrowUp')) next = value - step;
    else if (event.key === (edge === 'width' ? 'ArrowRight' : 'ArrowDown')) next = value + step;
    else return;
    event.preventDefault();
    next = clamp(next, min, max);
    if (edge === 'width') {
      if (next === state.width) return;
      keepZoom(Math.round(scale * 100));
      dispatch({ type: 'widthChanged', width: next });
      revealEdge(event.currentTarget);
    } else applyLive({ name: 'layout.setHeight', input: { height: next } }, HEIGHT_KEYS);
  };
  const activeWidth = cornerHovered || (size !== null && drag.current?.edge !== 'height');
  const activeHeight = cornerHovered || (size !== null && drag.current?.edge !== 'width');
  const edgeClasses =
    'pointer-events-auto absolute z-10 touch-none border-0 outline-none before:absolute before:bg-accent before:opacity-0 hover:before:opacity-100 focus-visible:before:opacity-100';
  return (
    // Keep handles in the paper's hit path, cancelling its transform so their edges, grip
    // and readout remain screen-sized. The transparent layer lets chart presses through.
    <div
      className="pointer-events-none absolute left-0 top-0 origin-top-left"
      style={{
        width: state.width * scale,
        height: measuredHeight * scale,
        transform: `scale(${1 / scale})`,
      }}
    >
      <hr
        aria-label="Chart width"
        aria-orientation="vertical"
        tabIndex={0}
        aria-valuenow={state.width}
        aria-valuemin={PREVIEW_WIDTH_RANGE.min}
        aria-valuemax={PREVIEW_WIDTH_RANGE.max}
        onPointerDown={(event) => start(event, 'width')}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onKeyDown={(event) => key(event, 'width')}
        onDoubleClick={() => reset('width')}
        className={classes(
          edgeClasses,
          'inset-y-0 -right-1 h-auto w-2 cursor-ew-resize before:inset-y-0 before:left-1 before:w-px focus-visible:before:w-0.5',
          activeWidth && 'before:opacity-100',
        )}
      />
      {!isTable && (
        <>
          <hr
            aria-label="Chart height"
            aria-orientation="horizontal"
            tabIndex={0}
            aria-valuenow={savedHeight ?? measuredHeight}
            aria-valuemin={minHeight}
            aria-valuemax={CHART_HEIGHT_RANGE.max}
            onPointerDown={(event) => start(event, 'height')}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={cancel}
            onLostPointerCapture={cancel}
            onKeyDown={(event) => key(event, 'height')}
            onDoubleClick={() => reset('height')}
            onBlur={() => closeEditGroup(HEIGHT_KEYS)}
            className={classes(
              edgeClasses,
              'inset-x-0 -bottom-1 h-2 cursor-ns-resize before:inset-x-0 before:top-1 before:h-px focus-visible:before:h-0.5',
              activeHeight && 'before:opacity-100',
            )}
          />
          <div
            aria-hidden="true"
            onPointerEnter={() => setCornerHovered(true)}
            onPointerLeave={() => setCornerHovered(false)}
            onPointerDown={(event) => start(event, 'both')}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={cancel}
            onLostPointerCapture={cancel}
            className={classes(
              'pointer-events-auto absolute z-20 -right-1 -bottom-1 size-2 touch-none cursor-nwse-resize border',
              size !== null ? 'border-accent bg-accent' : 'border-line-control bg-canvas',
            )}
          />
        </>
      )}
      {size && (
        <output className="type-data pointer-events-none absolute inset-x-0 top-full pt-2 text-center text-ink-2">
          {size.width}
          {drag.current?.edge !== 'height' &&
            limitOf(size.width, PREVIEW_WIDTH_RANGE.min, PREVIEW_WIDTH_RANGE.max)}{' '}
          {'\u00d7'}{' '}
          {drag.current?.edge === 'width' ? (savedHeight ?? measuredHeight) : size.height}
          {drag.current?.edge !== 'width' &&
            limitOf(size.height, minHeight, CHART_HEIGHT_RANGE.max)}
        </output>
      )}
    </div>
  );
}

/** Names the limit a dimension has reached, so an edge that stops moving says why. */
function limitOf(value: number, min: number, max: number): string {
  return value === max ? ' max' : value === min ? ' min' : '';
}
