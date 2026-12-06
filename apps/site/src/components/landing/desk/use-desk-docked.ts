/** Measures whether the desk's inspector sits below its paper. */
import { type RefObject, useLayoutEffect, useState } from 'react';

/** Holds the player until layout is measured, then follows the desk's container layout. */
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
    const measure = () => {
      setDocked(side.getBoundingClientRect().top >= paper.getBoundingClientRect().bottom);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [rootRef, paperRef, sideRef]);
  return docked;
}
