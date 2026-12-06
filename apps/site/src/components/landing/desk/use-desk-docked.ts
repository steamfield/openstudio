/** Measures whether the desk's inspector sits below its paper. */
import { type RefObject, useLayoutEffect, useState } from 'react';
import { STACKED_QUERY } from '../../shared/use-media-query';

/**
 * Holds the player until layout is measured, then follows the desk's container layout
 * on the stacked page. From 64rem the desk never docks, even where its column is
 * narrow enough to put the inspector under the paper.
 */
export function useDeskDocked(
  rootRef: RefObject<HTMLElement | null>,
  paperRef: RefObject<HTMLElement | null>,
  sideRef: RefObject<HTMLElement | null>,
): boolean | null {
  const [docked, setDocked] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const paper = paperRef.current;
    const side = sideRef.current;
    if (!root || !paper || !side) return;
    const stacked = window.matchMedia(STACKED_QUERY);
    const measure = () => {
      // Both boxes share the desk as their offset parent; entrance transforms do not change layout.
      setDocked(stacked.matches && side.offsetTop >= paper.offsetTop + paper.offsetHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    stacked.addEventListener('change', measure);
    return () => {
      observer.disconnect();
      stacked.removeEventListener('change', measure);
    };
  }, [rootRef, paperRef, sideRef]);
  return docked;
}
