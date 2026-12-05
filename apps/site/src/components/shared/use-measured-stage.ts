/**
 * Measures what a demo desk lays over its live chart: the press targets for
 * the chart's parts and the height OpenChart actually drew, after every draw
 * and whenever the island asks (its `settle` handler does, so the pointer
 * aims at the boxes of the state it just drew). Refine and annotate share it.
 */
import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from 'react';

/** Reads target boxes from the stage and the drawn SVG (null before a draw). */
export type ReadTargets<Boxes> = (stage: HTMLElement, svg: SVGSVGElement | null) => Boxes;

/** What the island reads back. */
export type MeasuredStage<Boxes> = {
  /** The element the boxes are measured against; give it to `DemoDesk`. */
  stageRef: RefObject<HTMLDivElement | null>;
  boxes: Boxes;
  /** The drawn SVG's height, or 0 before a draw. */
  drawnHeight: number;
  /** Measures again now; wrap it in `flushSync` to read the boxes in the same task. */
  measure: () => void;
};

/**
 * Measures the stage around `host` after each draw.
 *
 * @param host The element OpenChart draws into.
 * @param draws The live chart's draw count; each new draw measures again.
 * @param readTargets Keep its identity until what it reads changes; a new one measures again.
 * @param empty The boxes before the first measure.
 */
export function useMeasuredStage<Boxes>(
  host: RefObject<HTMLElement | null>,
  draws: number,
  readTargets: ReadTargets<Boxes>,
  empty: Boxes,
): MeasuredStage<Boxes> {
  const stageRef = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState(empty);
  // OpenChart can draw taller than its host (on a phone it adds room for wrapped chrome).
  const [drawnHeight, setDrawnHeight] = useState(0);
  const measure = useCallback(() => {
    const stage = stageRef.current;
    const svg = host.current?.querySelector('svg') ?? null;
    if (!stage) return;
    setBoxes(readTargets(stage, svg));
    setDrawnHeight(svg?.getBoundingClientRect().height ?? 0);
  }, [host, readTargets]);
  useLayoutEffect(() => {
    if (draws > 0) measure();
  }, [draws, measure]);
  return { stageRef, boxes, drawnHeight, measure };
}
