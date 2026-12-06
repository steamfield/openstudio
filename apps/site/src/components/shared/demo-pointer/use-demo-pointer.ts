/**
 * The demo pointer player as a React hook. An island passes its root, its
 * script and its handlers, and renders `<DemoPointer>` and `<DemoControl>` with
 * what the hook returns.
 *
 * The player runs only once GSAP has loaded through `useMotionTools`, so under
 * reduced motion, before GSAP loads and when it fails to load, it does nothing
 * and the island keeps its server render or the reader's own changes. On
 * a coarse pointer it plays with a tap ring instead of an arrow.
 *
 * A docked island renders `<DemoPlaybar player={player} />` as the last child
 * of the stage's block and its panel's `<DemoControl>` only while
 * `!player.docked`. `stageRef` points at an element mounted with the root and
 * kept for the island's life, because the player reads it once when it starts.
 * `docked: null` holds the player until the island knows its layout.
 * A change to `docked` restarts the player, like motion or the pointer type.
 * A reader's pause before the one play survives those restarts.
 *
 * The script and timing are read when the player starts, so a new array or
 * object each render changes nothing mid-play; module constants are still the
 * clearest. Handlers may change every render; the player always calls the
 * latest ones. The script plays by itself at most once per mount: if the
 * player starts over after that play, it comes back `done`, with Replay.
 */
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useMediaQuery } from '../use-media-query';
import { useMotionTools } from '../use-motion-tools';
import type { DemoCaption } from './caption';
import {
  createDemoController,
  type DemoController,
  type DemoHandlers,
  type DemoStatus,
  watchReaderInput,
} from './controller';
import { gsapCursor, silentCursor, tapCursor } from './cursor';
import { compileScript, type DemoStep, type DemoTiming } from './script';

/** The query under which a demo uses a tap ring instead of an arrow. */
export const COARSE_POINTER_QUERY = '(pointer: coarse)';

/**
 * Where an island's playbar docks: inside `stageRef`'s element, the block
 * that holds the chart, while `docked` is true, which the island sets while
 * it stacks its chart over its controls. While docked the stage alone decides
 * whether the island is in view. Null holds the player until layout is known.
 */
export type DemoDock = { stageRef: RefObject<HTMLElement | null>; docked: boolean | null };

/** Options for one island's player. */
export type DemoPointerOptions = {
  /** The island's stacked layout, when it has a playbar. */
  dock?: DemoDock;
  /** The pace; the landing page's by default. Tests pass a fast one. */
  timing?: Partial<DemoTiming>;
  /** Names the island in logged errors, such as "the hero desk". */
  label?: string;
};

/** What an island renders and reads from its player. */
export type DemoPlayer = {
  status: DemoStatus;
  /** True after motion failed to load; omitted by players that cannot report availability. */
  unavailable?: boolean;
  /** True while the script is mid-run (playing or paused): skip side effects such as downloads. */
  playing: boolean;
  /** The pointer `<DemoPointer>` draws: an arrow for a fine pointer, a tap ring for a coarse one, none without motion. */
  cursor: 'arrow' | 'tap' | null;
  /** True while the island says it stacks (`dock.docked`). */
  docked: boolean;
  /** The control the script is using now, for the playbar; null when no script is running. */
  caption: DemoCaption | null;
  /** Attached by `<DemoPointer>` to the cursor element. */
  cursorRef: RefObject<HTMLDivElement | null>;
  /** Attached by `<DemoPointer>` to the ring a press sends out. */
  ringRef: RefObject<HTMLDivElement | null>;
  /** Continues a paused demo. */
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
  const { timing, label = 'landing', dock } = options;
  const docked = dock ? dock.docked : false;
  const stageRef = dock?.stageRef;
  const [unavailable, setUnavailable] = useState(false);
  const motionFailed = useCallback(() => setUnavailable(true), []);
  const tools = useMotionTools(`the ${label} demo`, motionFailed);
  const coarse = useMediaQuery(COARSE_POINTER_QUERY, false);
  const [caption, setCaption] = useState<DemoCaption | null>(null);
  const [status, setStatus] = useState<DemoStatus>('still');
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<DemoController | null>(null);
  const handlersRef = useRef(handlers);
  const scriptRef = useRef(script);
  const timingRef = useRef(timing);
  // Survives the controller: one play per mount, whichever controller ran it.
  const playedRef = useRef(false);
  const pausedRef = useRef(false);
  const warnedMissingStageRef = useRef(false);
  useLayoutEffect(() => {
    handlersRef.current = handlers;
    scriptRef.current = script;
    timingRef.current = timing;
  });

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return watchReaderInput(root, () => {
      pausedRef.current = false;
      if (!controllerRef.current) playedRef.current = true;
    });
  }, [rootRef]);

  useEffect(() => {
    const root = rootRef.current;
    if (!tools || !root || docked === null) return;
    const watched = docked ? (stageRef?.current ?? root) : root;
    if (docked && !stageRef?.current && !warnedMissingStageRef.current) {
      warnedMissingStageRef.current = true;
      console.warn(
        `The ${label} demo is docked without a stage, so its root decides when it is in view.`,
      );
    }
    const played = playedRef.current;
    const paused = pausedRef.current;
    const controller = createDemoController({
      root,
      watched,
      onCaption: setCaption,
      timeline: compileScript(scriptRef.current, timingRef.current),
      handlers: () => handlersRef.current,
      makeCursor: (clock) => {
        const cursor = cursorRef.current;
        if (coarse)
          return ringRef.current ? tapCursor(ringRef.current, tools, clock) : silentCursor(clock);
        return cursor ? gsapCursor(cursor, root, tools, ringRef.current) : silentCursor(clock);
      },
      onStatus: (next, sync) => (sync ? flushSync(() => setStatus(next)) : setStatus(next)),
      label,
      played,
      paused,
      onPlayed: () => {
        playedRef.current = true;
      },
    });
    controllerRef.current = controller;
    setStatus(played ? 'done' : paused ? 'paused' : 'waiting');
    return () => {
      controller.dispose();
      controllerRef.current = null;
      setStatus('still');
    };
  }, [tools, coarse, docked, rootRef, label, stageRef]);

  return {
    status,
    unavailable,
    playing: status === 'playing' || status === 'paused',
    cursor: tools === null ? null : coarse ? 'tap' : 'arrow',
    docked: docked === true,
    caption,
    cursorRef,
    ringRef,
    play: () => {
      pausedRef.current = false;
      controllerRef.current?.play();
    },
    pause: () => {
      pausedRef.current = true;
      controllerRef.current?.pause();
    },
    replay: () => {
      pausedRef.current = false;
      controllerRef.current?.replay();
    },
  };
}
