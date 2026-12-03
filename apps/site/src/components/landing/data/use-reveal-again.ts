/**
 * Replays a `@steamfield/ui/reveal` entrance on a container each time `key`
 * changes, for parts that arrive after the page's own reveal has run (the
 * suggestions a new paste brings). The container drops `data-revealed` for one
 * frame and takes it back, so its `[data-motion-part]` rows follow each other
 * in again. The reveal styles do nothing under reduced motion or without the
 * page's motion gate, so neither does this.
 */
import { useEffect, useState } from 'react';

/** Whether the container should carry `data-revealed` now. True on the server and in the first render. */
export function useRevealAgain(key: string): boolean {
  const [revealed, setRevealed] = useState(true);
  const [seen, setSeen] = useState(key);
  if (key !== seen) {
    setSeen(key);
    setRevealed(false);
  }
  useEffect(() => {
    if (revealed) return;
    // Two frames: the hidden start state must be painted before the transition can run from it.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setRevealed(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [revealed]);
  return revealed;
}
