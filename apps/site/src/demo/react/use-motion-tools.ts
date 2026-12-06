/**
 * GSAP for a React island, through `withMotion`: null until GSAP has loaded,
 * and null for good when the reader prefers reduced motion (or turns it on
 * later, which reverts the matchMedia context and clears the tools). A failed
 * load leaves the tools null and notifies the island through `onFailure`.
 */
import { useEffect, useState } from 'react';
import { type MotionTools, withMotion } from '../../scripts/motion';

/**
 * GSAP and its plugins once loaded, or null while motion is off or loading.
 *
 * Calls `onFailure` when the load fails; loading and reduced motion do not call it.
 *
 * @param label Names the island in the error logged when GSAP fails to load, such as "the hero desk".
 */
export function useMotionTools(label = 'an island', onFailure?: () => void): MotionTools | null {
  const [tools, setTools] = useState<MotionTools | null>(null);
  useEffect(
    () =>
      withMotion(
        label,
        (loaded) => {
          setTools(loaded);
          return () => setTools(null);
        },
        onFailure,
      ),
    [label, onFailure],
  );
  return tools;
}
