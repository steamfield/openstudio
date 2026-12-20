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
const Opening = createContext<Hold | null>(null);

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
function useOpeningSteps() {
  const [count, setCount] = useState<number | null>(null);
  useLayoutEffect(() => setCount((n) => n ?? 0), []);
  const hold = useCallback(() => {
    setCount((n) => (n ?? 0) + 1);
    return () => setCount((n) => (n ?? 0) - 1);
  }, []);
  return { hold, waiting: count !== 0 };
}

function bounce(cell: Element) {
  return cell
    .getAnimations()
    .find((motion) => motion instanceof CSSAnimation && motion.animationName === 'studio-hop');
}

/** Each cell changes course on its next impact. If the initial drop is
 * still underway, its first landing is already the start of the return. */
async function settleMark(mark: Element, current: () => boolean) {
  const cells = Array.from(mark.children);
  await Promise.all(
    cells.map(async (cell) => {
      const hop = bounce(cell);
      if (!hop?.effect) return;
      const pass = hop.effect.getComputedTiming().currentIteration;
      hop.effect.updateTiming({ iterations: pass == null ? 0 : pass + 1 });
      await Promise.allSettled([hop.finished]);
      if (!current()) return;
      cell.setAttribute('data-home', '');
      await Promise.allSettled(cell.getAnimations().map((motion) => motion.finished));
    }),
  );
}

/** Skip both the bounce and the fade if the destination beats the entrance delay. */
function useOpeningExit<T extends HTMLElement = HTMLDivElement>(
  pending: boolean,
  initial: T | null = null,
) {
  const ref = useRef(initial);
  const [shown, setShown] = useState(pending);
  useLayoutEffect(() => {
    const frame = ref.current;
    if (pending) {
      frame?.removeAttribute('data-leaving');
      const mark = frame?.querySelector('.studio-activity');
      for (const cell of mark?.children ?? []) {
        cell.removeAttribute('data-home');
        bounce(cell)?.effect?.updateTiming({ iterations: Infinity });
      }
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
      if (mark) await settleMark(mark, () => current);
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

/** Mount the destination under its opening frame so its own reads and
 * first draw finish before the fade. A parent frame already covers direct links. */
export function OpeningFrame({
  pending = false,
  placeholder,
  children,
}: {
  pending?: boolean;
  placeholder: ReactNode;
  children: ReactNode;
}) {
  const parent = useContext(Opening);
  const { hold, waiting } = useOpeningSteps();
  const { visible, ref } = useOpeningExit(!parent && (pending || waiting));
  return (
    <Opening.Provider value={visible ? hold : parent}>
      {visible && (
        <div ref={ref} className="peer loading-transition absolute inset-0 z-10 bg-canvas">
          {placeholder}
        </div>
      )}
      <div
        inert={visible}
        aria-hidden={visible || undefined}
        className="h-full peer-[:not([data-leaving])]:invisible"
      >
        {children}
      </div>
    </Opening.Provider>
  );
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
