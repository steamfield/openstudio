/** Docs frame, live chart, playback controls and chapter captions. Nothing autoplays. */
import {
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { CONTROL_ATTRIBUTE } from '../player/controller';
import type { DemoCheckpoint } from '../player/script';
import { DemoControl } from './DemoControl';
import { DemoPointer } from './DemoPointer';
import { type ChartSizes, chartHeightStyle } from './demo-stills';
import { StepList } from './StepList';
import type { DemoPlayer } from './use-demo';
import { useHydrated } from './use-hydrated';
import { PHONE_QUERY } from './use-media-query';
import '../styles/walkthrough.css';

/** What a walkthrough island module's hook and its page give the walkthrough. */
export type WalkthroughIslandProps = {
  demoId: string;
  /** The page's task, as in "Walkthrough: Make your first chart". */
  title: string;
  player: DemoPlayer;
  /** The editor-look panel. */
  panel: ReactNode;
  /** The live chart's host. */
  chart: ReactNode;
  /** The chart host's size rule also reserves the panel before hydration. */
  sizes?: ChartSizes;
  /** True once the live chart failed to draw. */
  chartFailed: boolean;
  /**
   * Puts the panel and chart in chapter `index`'s result after a seek.
   */
  showResult: (index: number) => Promise<void>;
  /**
   * Puts the panel and chart in chapter `index`'s start (its checkpoint). The island
   * measures chapter 1's start before the reader can play the script.
   */
  showStart: (index: number) => Promise<void>;
  /** Puts the panel and chart in the end state, which the island shows before Play. */
  showEnd: () => void | Promise<void>;
  /** The ref the island's `useDemo` plays in; the walkthrough attaches it to its root. */
  rootRef?: RefObject<HTMLElement | null>;
};

/** The state once chapter `index` is done: the next checkpoint, or `end`. */
export function chapterResult(
  chapters: readonly { checkpoint: DemoCheckpoint }[],
  end: DemoCheckpoint,
  index: number,
): DemoCheckpoint {
  return chapters[index + 1]?.checkpoint ?? end;
}

/** The control bar's line after a failed draw, in place of Play. */
export const CHART_FAILED_TEXT = "This demo couldn't draw. The steps still apply.";

/** The tooltip on panel controls the script doesn't use. */
export const INERT_HINT = 'Try this in the editor.';

/** Where "Open in the editor" goes: the editor, on this host. */
export const EDITOR_HREF = '/app/';

/** The props an inert control spreads: named disabled and described by the hint. */
export type InertControlProps = {
  'aria-disabled': true;
  'aria-describedby': string;
};

/**
 * Wraps a panel control the script doesn't touch: it stays styled as the real
 * control, but is `aria-disabled`, does nothing when pressed (the wrapper
 * stops the click before the control's own handler) and shows "Try this in
 * the editor." on hover and focus. Pressing it still takes the frame over, as
 * any press inside it does.
 */
export function InertControl({
  children,
}: {
  children: (props: InertControlProps) => ReactElement;
}) {
  const hint = useId();
  return (
    <span
      className="walkthrough-inert"
      onClickCapture={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {children({ 'aria-disabled': true, 'aria-describedby': hint })}
      <span role="tooltip" id={hint} className="walkthrough-tooltip">
        {INERT_HINT}
      </span>
    </span>
  );
}

/** The caption to read out, set when the chapter changes after mount or the reader seeks. */
function useAnnouncement(player: DemoPlayer): [string, (index: number) => void] {
  const [announced, setAnnounced] = useState<number | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setAnnounced(player.chapterIndex);
  }, [player.chapterIndex]);
  const count = player.chapters.length;
  const caption = announced === null ? undefined : player.chapters[announced]?.caption;
  return [caption ? `Step ${(announced ?? 0) + 1} of ${count}: ${caption}` : '', setAnnounced];
}

/** What the island asks of the walkthrough to put its panel in a state. */
type PanelShows = Pick<WalkthroughIslandProps, 'showResult' | 'showStart' | 'showEnd'>;

/**
 * Measures the panel in chapter 1's start and in every chapter's result once,
 * while the island is still invisible, and returns the tallest height (null
 * until done) for the panel to hold, so seeks and chapter changes never move
 * the page. The frame keeps its height while it measures (`lockedHeight`), so
 * the page below doesn't move then either. It finishes by showing the end
 * state, which the island shows before Play, even when a chapter failed to show.
 *
 * The chart's size rule reserves the desktop and tablet panel before this
 * measurement. Phones keep the server panel's height and let chapters change it.
 */
function useTallestPanel(
  frame: RefObject<HTMLDivElement | null>,
  panel: RefObject<HTMLDivElement | null>,
  count: number,
  shows: PanelShows,
  demoId: string,
): { tallest: number | null; lockedHeight: number | null } {
  const [lockedHeight, setLockedHeight] = useState<number | null>(null);
  const [tallest, setTallest] = useState<number | null>(null);
  const showsRef = useRef(shows);
  useLayoutEffect(() => {
    showsRef.current = shows;
  });
  useLayoutEffect(() => {
    const height = frame.current?.getBoundingClientRect().height;
    if (height !== undefined) setLockedHeight(height);
  }, [frame]);
  useEffect(() => {
    if (lockedHeight === null || tallest !== null) return;
    let cancelled = false;
    const measure = async () => {
      // Out of the effect, so the shows' `flushSync` redraws apply at once rather than being refused.
      await Promise.resolve();
      if (cancelled) return;
      let highest = 0;
      if (window.matchMedia(PHONE_QUERY).matches) {
        try {
          await showsRef.current.showEnd();
        } catch (error) {
          console.error(`The ${demoId} walkthrough could not show its end state.`, error);
        }
        if (cancelled) return;
        setTallest(highest);
        setLockedHeight(null);
        return;
      }
      const measureShown = async (what: string, show: () => Promise<void>) => {
        try {
          await show();
        } catch (error) {
          console.error(
            `The ${demoId} walkthrough could not show ${what} to measure its panel.`,
            error,
          );
          return;
        }
        if (cancelled) return;
        highest = Math.max(highest, panel.current?.getBoundingClientRect().height ?? 0);
      };
      await measureShown('the start of chapter 1', () => showsRef.current.showStart(0));
      for (let index = 0; index < count; index++) {
        await measureShown(`the result of chapter ${index + 1}`, () =>
          showsRef.current.showResult(index),
        );
        if (cancelled) return;
      }
      try {
        await showsRef.current.showEnd();
      } catch (error) {
        console.error(
          `The ${demoId} walkthrough could not return its panel to the end state.`,
          error,
        );
      }
      if (cancelled) return;
      setTallest(highest);
      setLockedHeight(null);
    };
    void measure();
    return () => {
      cancelled = true;
    };
  }, [lockedHeight, tallest, count, demoId, panel]);
  return { tallest, lockedHeight };
}

/** One docs walkthrough, around the parts its island module's hook returns. */
export function WalkthroughIsland({
  demoId,
  title,
  player,
  panel,
  chart,
  sizes,
  chartFailed,
  showResult,
  showStart,
  showEnd,
  rootRef,
}: WalkthroughIslandProps) {
  const root = useRef<HTMLFieldSetElement | null>(null);
  const attachRoot = useCallback(
    (element: HTMLFieldSetElement | null) => {
      root.current = element;
      if (rootRef) rootRef.current = element;
    },
    [rootRef],
  );
  const hydrated = useHydrated();
  // A seek shows the result; Play restores the chapter start before running it.
  const [showingResult, setShowingResult] = useState(false);
  const [announcement, announce] = useAnnouncement(player);
  const frame = useRef<HTMLDivElement | null>(null);
  const panelCell = useRef<HTMLDivElement | null>(null);
  const { tallest, lockedHeight } = useTallestPanel(
    frame,
    panelCell,
    player.chapters.length,
    { showResult, showStart, showEnd },
    demoId,
  );

  const count = player.chapters.length;
  const last = count - 1;
  const index = player.chapterIndex;
  // Names the latest reader action that changes what the panel shows (seek, Play from a result,
  // Replay, Pause), so an earlier one that finishes late does nothing.
  const latestAction = useRef(0);
  // The seek in flight, if any: Play waits for it, as the controller's own Play does.
  const seeking = useRef<number | null>(null);
  const beginAction = () => {
    latestAction.current += 1;
    return latestAction.current;
  };
  const seek = async (target: number) => {
    if (target < 0 || target > last) return;
    const action = beginAction();
    seeking.current = action;
    announce(target);
    try {
      const landed = await player.seek(target, () => showResult(target));
      if (action !== latestAction.current || !landed) return;
      setShowingResult(true);
    } finally {
      if (seeking.current === action) seeking.current = null;
    }
  };
  const playFromStart = async (action: number, chapter: number) => {
    seeking.current = action;
    try {
      const landed = await player.seek(chapter);
      if (action !== latestAction.current || !landed) return;
      setShowingResult(false);
      player.play();
    } catch (error) {
      console.error(
        `The ${demoId} walkthrough could not start chapter ${chapter + 1} from its start.`,
        error,
      );
    } finally {
      if (seeking.current === action) seeking.current = null;
    }
  };
  // The script plays a chapter from its start, so a panel left on a chapter's result goes back first.
  const control: Pick<DemoPlayer, 'status' | 'play' | 'pause' | 'replay'> = {
    status: player.status,
    pause: () => {
      beginAction();
      seeking.current = null;
      player.pause();
    },
    replay: () => {
      beginAction();
      seeking.current = null;
      setShowingResult(false);
      player.replay();
    },
    play: () => {
      if (seeking.current !== null) return;
      if (!showingResult) return player.play();
      void playFromStart(beginAction(), index);
    },
  };

  return (
    <fieldset
      ref={attachRoot}
      className="walkthrough-island"
      aria-label={`Walkthrough: ${title}`}
      data-hydrated={hydrated && tallest !== null ? '' : undefined}
      data-measuring={lockedHeight === null ? undefined : ''}
      data-result={showingResult ? '' : undefined}
      style={
        {
          ...(sizes ? chartHeightStyle(sizes) : {}),
          '--walkthrough-frame-height': lockedHeight === null ? undefined : `${lockedHeight}px`,
          '--walkthrough-panel-height': tallest === null ? undefined : `${tallest}px`,
        } as CSSProperties
      }
    >
      <div ref={frame} className="walkthrough-frame">
        <section className="walkthrough-chart" aria-label="Chart">
          <div
            className="walkthrough-live"
            data-failed={chartFailed ? '' : undefined}
            aria-hidden={chartFailed || undefined}
          >
            {chart}
          </div>
        </section>
        <div ref={panelCell} className="walkthrough-panel">
          {panel}
        </div>
        <div className="walkthrough-bar" {...{ [CONTROL_ATTRIBUTE]: '' }}>
          {chartFailed ? (
            <p className="walkthrough-failed">{CHART_FAILED_TEXT}</p>
          ) : (
            <DemoControl player={control} className="walkthrough-play" />
          )}
          <span className="walkthrough-count">
            {index + 1} of {count}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            aria-disabled={index === 0 ? true : undefined}
            onClick={() => void seek(index - 1)}
          >
            Back
          </button>
          <button
            type="button"
            className="btn btn-sm"
            aria-disabled={index === last ? true : undefined}
            onClick={() => void seek(index + 1)}
          >
            Next
          </button>
          <a
            className="walkthrough-editor"
            href={EDITOR_HREF}
            data-emphasis={player.status === 'done' ? '' : undefined}
          >
            Open in the editor
          </a>
        </div>
      </div>
      <div {...{ [CONTROL_ATTRIBUTE]: '' }}>
        <StepList
          captions={player.chapters.map(({ caption }) => caption)}
          current={index}
          onSeek={(target) => void seek(target)}
        />
      </div>
      <output className="walkthrough-announcer">{announcement}</output>
      <DemoPointer player={player} />
    </fieldset>
  );
}
