/** A compact live drawing pinned above the panel of fields once its top reaches the drawing's bottom. */
import {
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import type { SupportedSpec } from '../../../lib/studio-demo';
import { useLiveChart } from '../use-live-chart';
import './pinned-chart.css';
import { watchPinnedFocus } from './pinned-focus';
import {
  type PinnedViewport,
  pinnedChartHeight,
  pinnedLayout,
  viewportScreenHeight,
} from './pinned-layout';

type PinnedBox = { left: number; width: number };
type PanelIntersection = {
  intersecting: boolean;
  observer: IntersectionObserver;
  listeners: Set<() => void>;
};

const panelIntersections = new WeakMap<HTMLElement, PanelIntersection>();

/** Reads only the viewport values needed by the layout calculation. */
function readViewport(): PinnedViewport | null {
  const viewport = window.visualViewport;
  return viewport
    ? {
        height: viewport.height,
        scale: viewport.scale,
        offsetLeft: viewport.offsetLeft,
        offsetTop: viewport.offsetTop,
      }
    : null;
}

/** Follows the visible screen height while the stacked panel intersects it, including the keyboard. */
export function usePinnedChartHeight(
  docked: boolean,
  sideRef: RefObject<HTMLElement | null>,
): number {
  const [height, setHeight] = useState(256);
  const intersecting = usePanelIntersection(sideRef, docked);
  useLayoutEffect(() => {
    if (!intersecting) return;
    const viewport = window.visualViewport ?? window;
    const measure = () => setHeight(pinnedChartHeight(readViewport(), window.innerHeight));
    measure();
    viewport.addEventListener('resize', measure);
    return () => {
      viewport.removeEventListener('resize', measure);
    };
  }, [intersecting]);
  return height;
}

/** Shares one observer between a panel's height hook and its compact drawing. */
function watchPanelIntersection(side: HTMLElement, notify: () => void) {
  let panel = panelIntersections.get(side);
  if (!panel) {
    const observer = new IntersectionObserver((entries) => {
      const panel = panelIntersections.get(side);
      if (!panel) return;
      for (const entry of entries) {
        if (panel.intersecting === entry.isIntersecting) continue;
        panel.intersecting = entry.isIntersecting;
        for (const listener of panel.listeners) listener();
      }
    });
    panel = { intersecting: false, observer, listeners: new Set() };
    panelIntersections.set(side, panel);
    observer.observe(side);
  }
  panel.listeners.add(notify);
  return () => {
    panel.listeners.delete(notify);
    if (panel.listeners.size > 0) return;
    panel.observer.disconnect();
    panelIntersections.delete(side);
  };
}

/** Reads a panel's shared intersection state without measuring it on every page scroll. */
function usePanelIntersection(sideRef: RefObject<HTMLElement | null>, enabled = true) {
  const subscribe = useCallback(
    (notify: () => void) => {
      const side = sideRef.current;
      return side && enabled ? watchPanelIntersection(side, notify) : () => {};
    },
    [sideRef, enabled],
  );
  const snapshot = useCallback(() => {
    const side = sideRef.current;
    return Boolean(enabled && side && panelIntersections.get(side)?.intersecting);
  }, [sideRef, enabled]);
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

/** Measures the overlay in rect space, caching its bottom between viewport changes. */
function usePinnedGeometry(
  sideRef: RefObject<HTMLElement | null>,
  pinnedRef: RefObject<HTMLElement | null>,
  intersecting: boolean,
) {
  const [box, setBox] = useState<PinnedBox | null>(null);
  useLayoutEffect(() => {
    const side = sideRef.current;
    const pinned = pinnedRef.current;
    if (!side || !pinned || !intersecting) return;
    let bottom = 0;
    const measure = (viewportChanged = false) => {
      const viewport = readViewport();
      const inspector = side.getBoundingClientRect();
      let layout = pinnedLayout(viewport, inspector, { bottom });
      if (viewportChanged) {
        pinned.style.transform = layout.transform;
        bottom = pinned.getBoundingClientRect().bottom;
        layout = pinnedLayout(viewport, inspector, { bottom });
      }
      setBox((before) => {
        if (!layout.shown) return null;
        if (before?.left === inspector.left && before.width === inspector.width) return before;
        return { left: inspector.left, width: inspector.width };
      });
    };
    return watchPinnedBox(
      side,
      pinned,
      () => measure(),
      () => measure(true),
    );
  }, [sideRef, pinnedRef, intersecting]);
  return intersecting ? box : null;
}

/** Keeps focus tracking across height changes while the panel intersects, until a failed draw. */
function usePinnedFocus(
  sideRef: RefObject<HTMLElement | null>,
  pinnedRef: RefObject<HTMLElement | null>,
  failed: boolean,
  intersecting: boolean,
) {
  useLayoutEffect(() => {
    const side = sideRef.current;
    const pinned = pinnedRef.current;
    if (!side || !pinned || failed || !intersecting) return;
    return watchPinnedFocus(side, pinned, {
      layout: () =>
        pinnedLayout(readViewport(), side.getBoundingClientRect(), pinned.getBoundingClientRect()),
      height: () => viewportScreenHeight(readViewport(), window.innerHeight),
    });
  }, [sideRef, pinnedRef, failed, intersecting]);
}

/** Watches the geometry of the panel of fields and visual-viewport panning for one mounted pin. */
function watchPinnedBox(
  side: HTMLElement,
  pinned: HTMLElement,
  measure: () => void,
  measureViewport: () => void,
) {
  const viewport = window.visualViewport;
  const resizeTarget = viewport ?? window;
  measureViewport();
  // Page scrolling moves the panel without panning the visual viewport.
  window.addEventListener('scroll', measure, { passive: true });
  resizeTarget.addEventListener('resize', measureViewport);
  viewport?.addEventListener('scroll', measureViewport, { passive: true });
  const observer = new ResizeObserver(measureViewport);
  observer.observe(side);
  observer.observe(pinned);
  return () => {
    window.removeEventListener('scroll', measure);
    resizeTarget.removeEventListener('resize', measureViewport);
    viewport?.removeEventListener('scroll', measureViewport);
    observer.disconnect();
  };
}

/** Draws and watches only while the panel intersects the viewport, retiring a failed docked drawing. */
export function PinnedChart({
  spec,
  height,
  sideRef,
  label,
}: {
  /** The island’s current spec, already compacted for this height. */
  spec: SupportedSpec;
  label: string;
  height: number;
  sideRef: RefObject<HTMLElement | null>;
}) {
  const pinned = useRef<HTMLElement>(null);
  const intersecting = usePanelIntersection(sideRef);
  const box = usePinnedGeometry(sideRef, pinned, intersecting);
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  usePinnedFocus(sideRef, pinned, failed, intersecting);
  const chart = useLiveChart(host, box && !failed ? spec : null, {
    label,
    waitForEntrance: false,
  });
  useLayoutEffect(() => {
    if (chart.state === 'failed') setFailed(true);
  }, [chart.state]);
  return createPortal(
    <section
      ref={pinned}
      aria-label="Pinned chart"
      aria-hidden="true"
      className="pinned"
      data-drawn={box && !failed && chart.state === 'drawn' ? '' : undefined}
      style={{ left: box?.left, width: box?.width }}
    >
      <div ref={host} inert className="pinned-chart" style={{ height }} />
    </section>,
    document.body,
  );
}
