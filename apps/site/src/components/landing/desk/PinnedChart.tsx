/** A compact live drawing pinned above the inspector once its top reaches the drawing's bottom. */
import { type RefObject, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SupportedSpec } from '../../../lib/studio-demo';
import { useLiveChart } from '../../shared/use-live-chart';
import { compactSpec } from './compact-spec';
import { watchPinnedFocus } from './pinned-focus';
import { type PinnedViewport, pinnedChartHeight, pinnedLayout } from './pinned-layout';

type PinnedBox = { left: number; width: number; transform: string };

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

/** Includes the canvas padding and bottom hairline in the pinning boundary. */
function pinnedBoxHeight(chartHeight: number, style: CSSStyleDeclaration): number {
  return (
    chartHeight +
    Number.parseFloat(style.paddingTop) +
    Number.parseFloat(style.paddingBottom) +
    Number.parseFloat(style.borderBottomWidth)
  );
}

/** Measures the overlay without changing document flow and caches its padding and border per height. */
function usePinnedGeometry(
  sideRef: RefObject<HTMLElement | null>,
  pinnedRef: RefObject<HTMLElement | null>,
  chartHeight: number,
) {
  const insetRef = useRef(0);
  const [box, setBox] = useState<PinnedBox | null>(null);
  useLayoutEffect(() => {
    const side = sideRef.current;
    const pinned = pinnedRef.current;
    if (!side || !pinned) return;
    const height = pinnedBoxHeight(chartHeight, getComputedStyle(pinned));
    const inset = height - chartHeight;
    insetRef.current = inset;
    const measure = () => {
      const inspector = side.getBoundingClientRect();
      const layout = pinnedLayout(readViewport(), window.innerHeight, inspector, inset);
      setBox((before) => {
        if (!layout.shown) return null;
        if (
          before?.left === inspector.left &&
          before.width === inspector.width &&
          before.transform === layout.transform
        )
          return before;
        return { left: inspector.left, width: inspector.width, transform: layout.transform };
      });
    };
    return watchPinnedBox(side, measure);
  }, [sideRef, pinnedRef, chartHeight]);
  return { box, insetRef };
}

/** Keeps focus tracking alive across the chart's height changes, but not after a failed draw. */
function usePinnedFocus(
  sideRef: RefObject<HTMLElement | null>,
  pinnedRef: RefObject<HTMLElement | null>,
  insetRef: RefObject<number>,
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
          insetRef.current,
        ),
      height: () => Math.round(window.visualViewport?.height ?? window.innerHeight),
    });
  }, [sideRef, pinnedRef, insetRef, failed]);
}

/** Watches inspector geometry and visual-viewport panning for one mounted pin. */
function watchPinnedBox(side: HTMLElement, measure: () => void) {
  const viewport = window.visualViewport;
  measure();
  window.addEventListener('scroll', measure, { passive: true });
  window.addEventListener('resize', measure);
  viewport?.addEventListener('scroll', measure, { passive: true });
  viewport?.addEventListener('resize', measure);
  const observer = new ResizeObserver(measure);
  observer.observe(side);
  return () => {
    window.removeEventListener('scroll', measure);
    window.removeEventListener('resize', measure);
    viewport?.removeEventListener('scroll', measure);
    viewport?.removeEventListener('resize', measure);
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
  const { box, insetRef } = usePinnedGeometry(sideRef, pinned, height);
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  usePinnedFocus(sideRef, pinned, insetRef, failed);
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
      hidden={!box || failed}
      data-drawn={chart.state === 'drawn' ? '' : undefined}
      style={{ left: box?.left, width: box?.width, transform: box?.transform }}
    >
      <div ref={host} inert className="desk-pinned-chart" style={{ height }} />
    </section>,
    document.body,
  );
}
