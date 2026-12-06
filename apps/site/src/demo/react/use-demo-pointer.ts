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
 * The script and timing are read when the player starts, so a new array or
 * object each render changes nothing mid-play; module constants are still the
 * clearest. Handlers may change every render; the player always calls the
 * latest ones. The script plays by itself at most once per mount: if the
 * player starts over (motion or the pointer type changed), it comes back
 * `done`, with Replay.
 */
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  createDemoController,
  type DemoController,
  type DemoHandlers,
  type DemoStatus,
} from '../player/controller';
import { gsapCursor, silentCursor } from '../player/cursor';
import { compileScript, type DemoStep, type DemoTiming } from '../player/script';
import { useMediaQuery } from './use-media-query';
import { useMotionTools } from './use-motion-tools';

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
  /** Attached by `<DemoPointer>` to the ring a press sends out. */
  ringRef: RefObject<HTMLDivElement | null>;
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
 * @param script The steps, built with `move`, `click`, `type`, `drag`, `wait` and `settle`.
 * @param handlers The island's `reset`, `showEnd`, `type`, `drag` and `settle`.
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
  const ringRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<DemoController | null>(null);
  const handlersRef = useRef(handlers);
  const scriptRef = useRef(script);
  const timingRef = useRef(timing);
  // Survives the controller: one play per mount, whichever controller ran it.
  const playedRef = useRef(false);
  useLayoutEffect(() => {
    handlersRef.current = handlers;
    scriptRef.current = script;
    timingRef.current = timing;
  });

  useEffect(() => {
    const root = rootRef.current;
    if (!tools || !root) return;
    const mode = coarse ? 'manual' : 'auto';
    const played = playedRef.current;
    const controller = createDemoController({
      root,
      timeline: compileScript(scriptRef.current, timingRef.current),
      handlers: () => handlersRef.current,
      mode,
      makeCursor: (clock) => {
        const cursor = cursorRef.current;
        return mode === 'auto' && cursor
          ? gsapCursor(cursor, root, tools, ringRef.current)
          : silentCursor(clock);
      },
      onStatus: (next, sync) => (sync ? flushSync(() => setStatus(next)) : setStatus(next)),
      label,
      played,
      onPlayed: () => {
        playedRef.current = true;
      },
    });
    controllerRef.current = controller;
    setStatus(played ? 'done' : mode === 'auto' ? 'waiting' : 'ready');
    return () => {
      controller.dispose();
      controllerRef.current = null;
      setStatus('still');
    };
  }, [tools, coarse, rootRef, label]);

  return {
    status,
    playing: status === 'playing' || status === 'paused',
    cursor: tools !== null && !coarse,
    cursorRef,
    ringRef,
    play: () => controllerRef.current?.play(),
    pause: () => controllerRef.current?.pause(),
    replay: () => controllerRef.current?.replay(),
  };
}
