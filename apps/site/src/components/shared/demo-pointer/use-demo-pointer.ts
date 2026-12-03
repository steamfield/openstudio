/**
 * The demo pointer player as a React hook. An island passes its root, its
 * script and its handlers, and renders `<DemoPointer>` and `<DemoControl>` with
 * what the hook returns.
 *
 * The player runs only once GSAP has loaded through `useMotionTools`, so under
 * reduced motion, before GSAP loads and when it fails to load, it does nothing
 * and the island keeps its server render, which is the script's end state. On
 * a coarse pointer it never plays by itself; the control's Play runs the beats
 * without a cursor.
 *
 * Pass a script and timing that keep their identity across renders (module
 * constants): a new array restarts the player. Handlers may change every
 * render; the player always calls the latest ones.
 */
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useMediaQuery } from '../use-media-query';
import { useMotionTools } from '../use-motion-tools';
import {
  createDemoController,
  type DemoController,
  type DemoHandlers,
  type DemoStatus,
} from './controller';
import { gsapCursor, silentCursor } from './cursor';
import { compileScript, type DemoStep, type DemoTiming } from './script';

/** The query under which a demo shows its end state and waits for Play. */
export const COARSE_POINTER_QUERY = '(pointer: coarse)';

/** Options for one island's player. */
export type DemoPointerOptions = {
  /** The pace; the landing page's by default. Tests pass a fast one. */
  timing?: Partial<DemoTiming>;
  /** Names the island in logged errors, such as "the hero desk". */
  label?: string;
};

/** What an island renders and reads from its player. */
export type DemoPlayer = {
  status: DemoStatus;
  /** True while the script is mid-run (playing or paused): skip side effects such as downloads. */
  playing: boolean;
  /** True when the island should render `<DemoPointer>`: a fine pointer with motion on. */
  cursor: boolean;
  /** Attached by `<DemoPointer>` to the cursor element. */
  cursorRef: RefObject<HTMLDivElement | null>;
  /** Starts a coarse-pointer demo, or continues a paused one. */
  play: () => void;
  pause: () => void;
  /** Resets the island and plays the script again. */
  replay: () => void;
};

/**
 * Plays `script` once against the island at `rootRef` when it comes into view.
 *
 * @param rootRef The island's root element; targets resolve inside it, and the reader's input there stops the script.
 * @param script The steps, built with `move`, `click`, `type`, `wait` and `settle`.
 * @param handlers The island's `reset`, `showEnd`, `type` and `settle`.
 */
export function useDemoPointer(
  rootRef: RefObject<HTMLElement | null>,
  script: readonly DemoStep[],
  handlers: DemoHandlers,
  options: DemoPointerOptions = {},
): DemoPlayer {
  const { timing, label = 'landing' } = options;
  const tools = useMotionTools(`the ${label} demo`);
  const coarse = useMediaQuery(COARSE_POINTER_QUERY, false);
  const [status, setStatus] = useState<DemoStatus>('still');
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<DemoController | null>(null);
  const handlersRef = useRef(handlers);
  useLayoutEffect(() => {
    handlersRef.current = handlers;
  });
  const timeline = useMemo(() => compileScript(script, timing), [script, timing]);

  useEffect(() => {
    const root = rootRef.current;
    if (!tools || !root) return;
    const mode = coarse ? 'manual' : 'auto';
    const controller = createDemoController({
      root,
      timeline,
      handlers: () => handlersRef.current,
      mode,
      makeCursor: (clock) => {
        const cursor = cursorRef.current;
        return mode === 'auto' && cursor ? gsapCursor(cursor, root, tools) : silentCursor(clock);
      },
      onStatus: (next, sync) => (sync ? flushSync(() => setStatus(next)) : setStatus(next)),
      label,
    });
    controllerRef.current = controller;
    setStatus(mode === 'auto' ? 'waiting' : 'ready');
    return () => {
      controller.dispose();
      controllerRef.current = null;
      setStatus('still');
    };
  }, [tools, coarse, timeline, rootRef, label]);

  return {
    status,
    playing: status === 'playing' || status === 'paused',
    cursor: tools !== null && !coarse,
    cursorRef,
    play: () => controllerRef.current?.play(),
    pause: () => controllerRef.current?.pause(),
    replay: () => controllerRef.current?.replay(),
  };
}
