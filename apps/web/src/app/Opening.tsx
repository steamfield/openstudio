/** Keep the first screen in place while its destination mounts at full size. */
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

type Hold = () => () => void;
/** The active workspace or chart frame collects holds from its destination. */
export const Opening = createContext<Hold | null>(null);

/** A handoff (store to library, session to preview) releases and takes a hold in one commit.
 * Unmounting a failed or superseded screen releases its hold too.
 * @returns Whether an enclosing frame owns the loading experience.
 */
export function useOpeningStep(pending: boolean): boolean {
  const hold = useContext(Opening);
  useLayoutEffect(() => {
    if (pending && hold) return hold();
  }, [pending, hold]);
  return hold !== null;
}

/** Wait for the first commit before deciding that a screen has no work to do. */
export function useOpeningSteps() {
  const [count, setCount] = useState<number | null>(null);
  useLayoutEffect(() => setCount((n) => n ?? 0), []);
  const hold = useCallback(() => {
    setCount((n) => (n ?? 0) + 1);
    return () => setCount((n) => (n ?? 0) - 1);
  }, []);
  return { hold, waiting: count !== 0 };
}

/** Finish the logo's single entrance, then fade the placeholder. A fast read that
 * beats the entrance delay skips both. Cancelling motion also releases the screen. */
export function useOpeningExit<T extends HTMLElement = HTMLDivElement>(
  pending: boolean,
  initial: T | null = null,
) {
  const ref = useRef(initial);
  const [shown, setShown] = useState(pending);
  useLayoutEffect(() => {
    const frame = ref.current;
    if (pending) {
      frame?.removeAttribute('data-leaving');
      setShown(true);
      return;
    }
    if (!frame || getComputedStyle(frame).opacity === '0') {
      setShown(false);
      return;
    }
    let current = true;
    async function finish(node: HTMLElement) {
      const mark = node.querySelector('.studio-activity');
      const entrance = mark?.getAnimations({ subtree: true }) ?? [];
      await Promise.allSettled(entrance.map((motion) => motion.finished));
      if (!current) return;
      node.setAttribute('data-leaving', '');
      await Promise.allSettled(node.getAnimations().map((motion) => motion.finished));
      if (current) setShown(false);
    }
    void finish(frame);
    return () => {
      current = false;
    };
  }, [pending]);
  return { ref, visible: pending || shown };
}

/** The document owns this mark so downloading React never interrupts its entrance. */
export function Workspace({
  frame,
  root,
  children,
}: {
  frame: HTMLElement;
  root: HTMLElement;
  children: ReactNode;
}) {
  const { hold, waiting } = useOpeningSteps();
  const { visible } = useOpeningExit(waiting, frame);
  useLayoutEffect(() => {
    if (!visible) {
      frame.remove();
      root.inert = false;
    }
  }, [visible, frame, root]);
  return <Opening.Provider value={visible ? hold : null}>{children}</Opening.Provider>;
}
