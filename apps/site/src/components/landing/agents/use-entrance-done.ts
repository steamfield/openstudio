/**
 * Whether the reveal entrance of the frame around an island has finished, so a
 * chart mounted after it plays OpenChart's own entrance where the reader can see
 * it. `@steamfield/ui/reveal` hides a frame only while `<html>` carries
 * `data-motion-ready`; without JavaScript's gate, under reduced motion, or once
 * the gate fails open, nothing is hidden and the entrance counts as done.
 */
import { type RefObject, useEffect, useState } from 'react';

/** Resolves once every transition running on `element` has ended or been cancelled. */
async function transitionsEnded(element: Element): Promise<void> {
  // A cancelled transition rejects `finished`; it has stopped either way.
  await Promise.allSettled(element.getAnimations().map((animation) => animation.finished));
}

/**
 * True once the `[data-reveal]` container around `ref` is revealed and its
 * `[data-motion]` frame has stopped moving, or at once when nothing is hidden.
 * False on the server and in the first client render.
 */
export function useEntranceDone(ref: RefObject<HTMLElement | null>): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const element = ref.current;
    const root = document.documentElement;
    const container = element?.closest('[data-reveal]');
    const frame = element?.closest('[data-motion]') ?? container;
    let active = true;
    const finish = () => {
      if (active) setDone(true);
    };
    const hidden = () => root.hasAttribute('data-motion-ready');
    if (!container || !frame || !hidden()) {
      finish();
      return;
    }
    const check = () => {
      if (!hidden()) finish();
      else if (container.hasAttribute('data-revealed')) void transitionsEnded(frame).then(finish);
      else return;
      observer.disconnect();
    };
    const observer = new MutationObserver(check);
    observer.observe(container, { attributes: true, attributeFilter: ['data-revealed'] });
    observer.observe(root, { attributes: true, attributeFilter: ['data-motion-ready'] });
    check();
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [ref]);
  return done;
}
