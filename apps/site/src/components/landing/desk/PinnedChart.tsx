/** A compact live drawing pinned above the inspector once its top reaches the drawing's bottom. */
import { type RefObject, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SupportedSpec } from '../../../lib/studio-demo';
import { useLiveChart } from '../../shared/use-live-chart';
import { compactSpec } from './compact-spec';
import { watchPinnedFocus } from './pinned-focus';
import { type PinnedViewport, pinnedChartHeight, pinnedLayout } from './pinned-layout';

type PinnedBox = { left: number; width: number };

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

/** Follows the visible screen height while the desk is stacked, including the phone keyboard. */
export function usePinnedChartHeight(docked: boolean): number {
  const [height, setHeight] = useState(256);
  useLayoutEffect(() => {
    if (!docked) return;
    const viewport = window.visualViewport;
    const measure = () => setHeight(pinnedChartHeight(readViewport(), window.innerHeight));
    measure();
    viewport?.addEventListener('resize', measure);
    window.addEventListener('resize', measure);
    return () => {
      viewport?.removeEventListener('resize', measure);
      window.removeEventListener('resize', measure);
    };
  }, [docked]);
  return height;
}

/** Measures the overlay in rect space, caching its bottom between viewport changes. */
function usePinnedGeometry(
  sideRef: RefObject<HTMLElement | null>,
  pinnedRef: RefObject<HTMLElement | null>,
) {
  const [box, setBox] = useState<PinnedBox | null>(null);
  useLayoutEffect(() => {
    const side = sideRef.current;
    const pinned = pinnedRef.current;
    if (!side || !pinned) return;
    let bottom = 0;
    const measure = (viewportChanged = false) => {
      const viewport = readViewport();
      const inspector = side.getBoundingClientRect();
      let layout = pinnedLayout(viewport, window.innerHeight, inspector, { bottom });
      if (viewportChanged) {
        pinned.style.transform = layout.transform;
        bottom = pinned.getBoundingClientRect().bottom;
        layout = pinnedLayout(viewport, window.innerHeight, inspector, { bottom });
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
  }, [sideRef, pinnedRef]);
  return box;
}

/** Keeps focus tracking alive across the chart's height changes, but not after a failed draw. */
function usePinnedFocus(
  sideRef: RefObject<HTMLElement | null>,
  pinnedRef: RefObject<HTMLElement | null>,
  failed: boolean,
) {
  useLayoutEffect(() => {
    const side = sideRef.current;
    const pinned = pinnedRef.current;
    if (!side || !pinned || failed) return;
    return watchPinnedFocus(side, pinned, {
      layout: () =>
        pinnedLayout(
          readViewport(),
          window.innerHeight,
          side.getBoundingClientRect(),
          pinned.getBoundingClientRect(),
        ),
      height: () => Math.round(window.visualViewport?.height ?? window.innerHeight),
    });
  }, [sideRef, pinnedRef, failed]);
}

/** Watches inspector geometry and visual-viewport panning for one mounted pin. */
function watchPinnedBox(
  side: HTMLElement,
  pinned: HTMLElement,
  measure: () => void,
  measureViewport: () => void,
) {
  const viewport = window.visualViewport;
  measureViewport();
  window.addEventListener('scroll', measure, { passive: true });
  window.addEventListener('resize', measureViewport);
  viewport?.addEventListener('scroll', measureViewport, { passive: true });
  viewport?.addEventListener('resize', measureViewport);
  const observer = new ResizeObserver(measureViewport);
  observer.observe(side);
  observer.observe(pinned);
  return () => {
    window.removeEventListener('scroll', measure);
    window.removeEventListener('resize', measureViewport);
    viewport?.removeEventListener('scroll', measureViewport);
    viewport?.removeEventListener('resize', measureViewport);
    observer.disconnect();
  };
}

/** Mounts only near the inspector and retires a failed compact drawing for this docked visit. */
export function PinnedChart({
  spec,
  height,
  sideRef,
}: {
  spec: SupportedSpec;
  height: number;
  sideRef: RefObject<HTMLElement | null>;
}) {
  const pinned = useRef<HTMLElement>(null);
  const box = usePinnedGeometry(sideRef, pinned);
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  usePinnedFocus(sideRef, pinned, failed);
  const compact = useMemo(() => compactSpec(spec, height), [spec, height]);
  const chart = useLiveChart(host, box && !failed ? compact : null, {
    label: 'pinned hero desk',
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
      className="desk-pinned"
      data-drawn={box && !failed && chart.state === 'drawn' ? '' : undefined}
      style={{ left: box?.left, width: box?.width }}
    >
      <div ref={host} inert className="desk-pinned-chart" style={{ height }} />
    </section>,
    document.body,
  );
}
