/** A second live drawing that follows the inspector while the full paper is above the screen. */
import { type RefObject, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SupportedSpec } from '../../../lib/studio-demo';
import { useLiveChart } from '../../shared/use-live-chart';
import { compactSpec } from './compact-spec';

type PinnedBox = { left: number; width: number };

/** Measures the overlay without writing to the document's flow or scroll position. */
function usePinnedBox(
  paperRef: RefObject<HTMLElement | null>,
  sideRef: RefObject<HTMLElement | null>,
): PinnedBox | null {
  const [box, setBox] = useState<PinnedBox | null>(null);
  useLayoutEffect(() => {
    const paper = paperRef.current;
    const side = sideRef.current;
    if (!paper || !side) return;
    const measure = () => {
      const full = paper.getBoundingClientRect();
      const inspector = side.getBoundingClientRect();
      const visible =
        full.bottom < full.height / 3 && inspector.bottom > 0 && inspector.top < window.innerHeight;
      setBox((before) => {
        if (!visible) return null;
        if (before?.left === inspector.left && before.width === inspector.width) return before;
        return { left: inspector.left, width: inspector.width };
      });
    };
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    const observer = new ResizeObserver(measure);
    observer.observe(paper);
    observer.observe(side);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      observer.disconnect();
    };
  }, [paperRef, sideRef]);
  return box;
}

/** Mounts only near the inspector and retires a failed compact drawing for this docked visit. */
export function PinnedChart({
  spec,
  paperRef,
  sideRef,
}: {
  spec: SupportedSpec;
  paperRef: RefObject<HTMLElement | null>;
  sideRef: RefObject<HTMLElement | null>;
}) {
  const box = usePinnedBox(paperRef, sideRef);
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const compact = useMemo(() => compactSpec(spec), [spec]);
  const chart = useLiveChart(host, box && !failed ? compact : null, {
    label: 'pinned hero desk',
    waitForEntrance: false,
  });
  useLayoutEffect(() => {
    if (chart.state === 'failed') setFailed(true);
  }, [chart.state]);
  return createPortal(
    <section
      aria-label="Pinned chart"
      aria-hidden="true"
      inert
      className="desk-pinned"
      hidden={!box || failed}
      data-drawn={chart.state === 'drawn' ? '' : undefined}
      style={{ left: box?.left, width: box?.width }}
    >
      <div ref={host} className="desk-pinned-chart" />
    </section>,
    document.body,
  );
}
