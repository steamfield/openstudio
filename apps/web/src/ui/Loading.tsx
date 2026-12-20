/** Layouts for content we can anticipate. One Working status describes the whole wait. */
import {
  createContext,
  type ReactNode,
  type RefObject,
  type TransitionEvent,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { classes } from './classes';
import { Skeleton } from './Skeleton';
import { Working } from './Working';

const Sequence = createContext<{
  painted: boolean;
  setPainted: (value: boolean) => void;
} | null>(null);

/** Carry a visible placeholder across a change of owner, such as a lazy import resolving. */
export function LoadingSequence({ active, children }: { active: boolean; children: ReactNode }) {
  const [painted, setPainted] = useState(false);
  // Leaving mid-request also ends the sequence, even if its final stage never mounts.
  if (!active && painted) setPainted(false);
  return (
    <Sequence.Provider value={active ? { painted, setPainted } : null}>
      {children}
    </Sequence.Provider>
  );
}

/** Earlier stages mark the first visible entrance. The final stage resets it once ready. */
export function useLoadingStage(visible = true) {
  const sequence = useContext(Sequence);
  const setPainted = sequence?.setPainted;
  useLayoutEffect(() => {
    if (!visible) setPainted?.(false);
  }, [visible, setPainted]);
  return {
    'data-continuing': sequence?.painted || undefined,
    onTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
      if (
        event.target === event.currentTarget &&
        event.nativeEvent.propertyName === 'opacity' &&
        !event.currentTarget.inert
      )
        setPainted?.(true);
    },
  };
}

/** Attach to the element with the loading-transition utility. */
export interface LoadingTransitionProps {
  ref: RefObject<HTMLDivElement | null>;
  inert: boolean;
  'data-leaving'?: boolean;
}

/** The placeholder remains visible until its exit finishes. */
export interface LoadingTransition {
  visible: boolean;
  props: LoadingTransitionProps;
}

/**
 * Keep only a painted placeholder for its exit. CSS starts no transition for a fast
 * response, hidden tab panel or reduced motion. A new request supersedes the exit.
 */
export function useLoadingTransition(pending: boolean): LoadingTransition {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(pending);
  useLayoutEffect(() => {
    if (pending) {
      // A fast restore can finish before the next paint. Establish the inherited
      // opacity now so the new owner can still fade the visible placeholder out.
      if (ref.current?.hasAttribute('data-continuing')) void getComputedStyle(ref.current).opacity;
      setShown(true);
      return;
    }
    const exit = ref.current
      ?.getAnimations()
      .find(
        (animation) =>
          animation instanceof CSSTransition && animation.transitionProperty === 'opacity',
      );
    if (!exit) {
      setShown(false);
      return;
    }
    let current = true;
    const finish = () => {
      if (current) setShown(false);
    };
    // Switching tabs or turning on reduced motion can cancel a running transition.
    void exit.finished.then(finish, finish);
    return () => {
      current = false;
    };
  }, [pending]);
  return {
    visible: pending || shown,
    props: { ref, inert: !pending, 'data-leaving': !pending || undefined },
  };
}

const widths = ['w-3/5', 'w-4/5', 'w-1/2', 'w-2/3'];

/** Use a separate placeholder when the live status belongs in a persistent header. */
export type LoadingLayout = 'text' | 'settings' | 'list' | 'table' | 'tiles';

/** Decorative content only. Pair it with a visible status in the same surface. */
export function LoadingPlaceholder({ layout }: { layout: LoadingLayout }) {
  switch (layout) {
    case 'text':
      return (
        <div aria-hidden="true" className="grid gap-2">
          <Skeleton className="mb-2 h-5 w-3/4" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-5/6" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      );
    case 'settings':
      return (
        <div aria-hidden="true" className="divide-y divide-line">
          {widths.slice(0, 3).map((width) => (
            <div key={width} className="grid gap-3 py-4">
              <Skeleton className={`h-3 max-w-36 ${width}`} />
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-3 w-1/3 max-w-56" />
                <Skeleton className="h-control w-1/2 max-w-52" />
              </div>
            </div>
          ))}
        </div>
      );
    case 'tiles':
      return (
        <div
          aria-hidden="true"
          className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,225px),1fr))] gap-5"
        >
          {widths.map((width) => (
            <div key={width} className="grid gap-2">
              <Skeleton className="aspect-[8/5]" />
              <Skeleton className={`h-3 ${width}`} />
            </div>
          ))}
        </div>
      );
    case 'list':
    case 'table':
      return (
        <div aria-hidden="true" className="divide-y divide-line">
          {widths.map((width) =>
            layout === 'list' ? (
              <div key={width} className="flex h-12 items-center gap-3">
                <Skeleton className="h-8 w-12" />
                <div className="grid flex-1 gap-1.5">
                  <Skeleton className={`h-3 ${width}`} />
                  <Skeleton className="h-2 w-1/3" />
                </div>
              </div>
            ) : (
              <div key={width} className="grid h-12 grid-cols-[2fr_1fr_1fr_1fr] items-center gap-4">
                <Skeleton className={`h-3 ${width}`} />
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            ),
          )}
        </div>
      );
  }
}

/** Props for a loading status with optional reserved content space. */
export interface LoadingProps {
  label: string;
  layout?: LoadingLayout;
  className?: string;
  transition?: LoadingTransitionProps;
}

/** A single live status and a decorative preview, or just the status for an unknown result. */
export function Loading({ label, layout, className, transition }: LoadingProps) {
  return (
    <div {...transition} className={classes('loading-transition grid min-w-0 gap-3', className)}>
      <Working label={label} />
      {layout && <LoadingPlaceholder layout={layout} />}
    </div>
  );
}
