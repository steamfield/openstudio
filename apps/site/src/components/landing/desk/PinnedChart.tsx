/** A compact live drawing pinned above the inspector once its top reaches the drawing's bottom. */
import { type RefObject, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SupportedSpec } from '../../../lib/studio-demo';
import { useLiveChart } from '../../shared/use-live-chart';
import { compactSpec } from './compact-spec';
import {
  focusedScroll,
  type PinnedViewport,
  pinnedChartHeight,
  pinnedLayout,
} from './pinned-layout';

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

/** Keeps the current focused inspector control below the pin's visible bottom edge. */
function revealFocusedControl(side: HTMLElement, pinned: HTMLElement, inset: number) {
  const target = document.activeElement;
  if (!(target instanceof HTMLElement) || !side.contains(target)) return;
  if (pinned.hidden || !pinned.hasAttribute('data-drawn')) return;
  const layout = pinnedLayout(
    readViewport(),
    window.innerHeight,
    side.getBoundingClientRect(),
    inset,
  );
  const top = focusedScroll(layout, target.getBoundingClientRect());
  if (top !== 0) window.scrollBy({ top, behavior: 'instant' });
}

/** Re-checks focus after viewport changes settle, without following the reader's page scrolling. */
function watchPinnedFocus(side: HTMLElement, pinned: HTMLElement, inset: number) {
  let frame: number | null = null;
  const cancel = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };
  const reveal = () => revealFocusedControl(side, pinned, inset);
  const schedule = () => {
    if (frame !== null || !side.contains(document.activeElement)) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      reveal();
    });
  };
  const focus = () => {
    reveal();
    schedule();
  };
  const viewport = window.visualViewport;
  const resizeTarget = viewport ?? window;
  side.addEventListener('focusin', focus);
  side.addEventListener('focusout', cancel);
  resizeTarget.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule, { passive: true });
  schedule();
  return () => {
    cancel();
    side.removeEventListener('focusin', focus);
    side.removeEventListener('focusout', cancel);
    resizeTarget.removeEventListener('resize', schedule);
    viewport?.removeEventListener('scroll', schedule);
  };
}

/** Measures the overlay without changing document flow and follows focused controls across viewport changes. */
function usePinnedBox(
  sideRef: RefObject<HTMLElement | null>,
  pinnedRef: RefObject<HTMLElement | null>,
  chartHeight: number,
): PinnedBox | null {
  const [box, setBox] = useState<PinnedBox | null>(null);
  useLayoutEffect(() => {
    const side = sideRef.current;
    const pinned = pinnedRef.current;
    if (!side || !pinned) return;
    const height = pinnedBoxHeight(chartHeight, getComputedStyle(pinned));
    const inset = height - chartHeight;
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
    const stopGeometry = watchPinnedBox(side, measure);
    const stopFocus = watchPinnedFocus(side, pinned, inset);
    return () => {
      stopGeometry();
      stopFocus();
    };
  }, [sideRef, pinnedRef, chartHeight]);
  return box;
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
  const box = usePinnedBox(sideRef, pinned, height);
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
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
