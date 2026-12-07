/**
 * The client part of a docs walkthrough: the frame (the live chart or the
 * current chapter's still, beside the island's editor-look panel), the control
 * bar (Play, "N of M", Back, Next, "Open in the editor"), the step list and a
 * polite live region that reads out the caption when the chapter changes.
 *
 * Nothing autoplays: the island's player waits for Play. The player already
 * pauses any other walkthrough when this one plays, holds while out of view,
 * and hands the frame to the reader on their first press inside it. The
 * control bar and the step list are demo controls, so pressing them never
 * counts as taking over.
 *
 * A build-time still shows instead of the island's chart while the frame
 * holds the end state before the first seek, after a failed draw, and on a
 * phone or a coarse pointer until the reader starts the demo. The stills are
 * build-time files; `Walkthrough.astro` lists them on its wrapper
 * (`STILLS_ATTRIBUTE`), which the island reads once mounted. Before hydration
 * the island is laid out but invisible, in the same grid cell as the wrapper's
 * own final still and caption list, which stand in (walkthrough.css).
 *
 * One rule keeps the still, the chart and the panel telling the same story: a
 * seek the pointer can play from shows the chapter's start (its checkpoint),
 * and a seek nothing will play (no motion, a failed draw, or a still on a
 * phone before Play) shows the chapter's result (`chapterResult`), which is
 * what that chapter's still draws. The island's chart is always drawn from the
 * panel's project, so a reader's own change shows on it.
 */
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
import { CONTROL_ATTRIBUTE, watchReaderInput } from '../player/controller';
import type { DemoCheckpoint } from '../player/script';
import { DemoControl } from './DemoControl';
import { DemoPointer } from './DemoPointer';
import { StepList } from './StepList';
import type { DemoPlayer } from './use-demo';
import { useHydrated } from './use-hydrated';
import { PHONE_QUERY, useMediaQuery } from './use-media-query';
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
  /** True once the live chart failed to draw. */
  chartFailed: boolean;
  /**
   * Puts the panel and chart in chapter `index`'s result, the state its still
   * draws (`chapterResult`). The walkthrough calls it after a seek nothing will play.
   */
  showResult: (index: number) => Promise<void>;
  /**
   * Puts the panel and chart in chapter `index`'s start (its checkpoint). The island
   * measures chapter 1's start, which a reader reaches with Back, and never calls it otherwise.
   */
  showStart: (index: number) => Promise<void>;
  /** Puts the panel and chart in the end state, which the island shows before Play. */
  showEnd: () => void | Promise<void>;
  /** The ref the island's `useDemo` plays in; the walkthrough attaches it to its root. */
  rootRef?: RefObject<HTMLElement | null>;
};

/** One chapter's still: the chart once that chapter is done, at both widths. */
export type ChapterStill = { chapter: number; alt: string; narrow: string; wide: string };

/** A still's alt text for a chapter that ends before the chart exists. */
export const NO_CHART_ALT = 'No chart yet';

/**
 * The state once chapter `index` is done: the next chapter's checkpoint, or
 * `end` after the last. Stills draw it, and a seek nothing will play shows it.
 */
export function chapterResult(
  chapters: readonly { checkpoint: DemoCheckpoint }[],
  end: DemoCheckpoint,
  index: number,
): DemoCheckpoint {
  return chapters[index + 1]?.checkpoint ?? end;
}

/** The wrapper attribute holding the walkthrough's `ChapterStill` list as JSON. */
export const STILLS_ATTRIBUTE = 'data-walkthrough-stills';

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

/**
 * The stills `Walkthrough.astro` lists on the island's wrapper.
 * @throws {SyntaxError} When the attribute is not JSON, which only a broken build writes.
 */
function readStills(root: HTMLElement, demoId: string): ChapterStill[] {
  const listed = root.closest(`[${STILLS_ATTRIBUTE}]`)?.getAttribute(STILLS_ATTRIBUTE);
  if (listed == null) {
    console.error(
      `The ${demoId} walkthrough has no chapter stills. Render its island inside Walkthrough.astro.`,
    );
    return [];
  }
  return JSON.parse(listed) as ChapterStill[];
}

/** Whether the reader has started the demo: playing, played, or pressed inside the frame. */
function useStarted(root: RefObject<HTMLElement | null>, player: DemoPlayer): boolean {
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    return watchReaderInput(element, () => setTouched(true));
  }, [root]);
  return touched || !['still', 'ready'].includes(player.status);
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
 * Holding a taller panel than the server's grows the frame once, as it
 * hydrates. On a phone the stacked frame would grow by a whole panel just as
 * the reader scrolls to it, so a phone keeps the server's height and lets
 * chapters change it (phones get less polish than desktop: plan 27's log).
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

function Still({ still, eager }: { still: ChapterStill; eager: boolean }) {
  return (
    <picture className="walkthrough-still">
      <source media="(min-width: 40rem)" srcSet={still.wide} />
      <img src={still.narrow} alt={still.alt} loading={eager ? 'eager' : 'lazy'} />
    </picture>
  );
}

/** One docs walkthrough, around the parts its island module's hook returns. */
export function WalkthroughIsland({
  demoId,
  title,
  player,
  panel,
  chart,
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
  const phone = useMediaQuery(PHONE_QUERY, false);
  const coarse = useMediaQuery('(pointer: coarse)', false);
  const started = useStarted(root, player);
  const [stills, setStills] = useState<ChapterStill[]>([]);
  // A seek picks the still; before one, the reader sees what they will make.
  const [positioned, setPositioned] = useState(false);
  // True while the panel holds a chapter's result rather than a start the script can play from.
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
  useLayoutEffect(() => {
    if (root.current) setStills(readStills(root.current, demoId));
  }, [demoId]);

  const count = player.chapters.length;
  const last = count - 1;
  const index = player.chapterIndex;
  const stillBeforePlay = !started && (phone || coarse);
  const showStill = chartFailed || stillBeforePlay || (!started && !positioned);
  const still = stills[positioned || started ? index : last];
  // With no controller (reduced motion, or motion unavailable) status stays 'still' and nothing plays.
  const resultOnSeek = player.status === 'still' || chartFailed || stillBeforePlay;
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
    setPositioned(true);
    announce(target);
    try {
      const landed = await player.seek(target);
      if (action !== latestAction.current || !landed) return;
      if (resultOnSeek) await showResult(target);
      if (action !== latestAction.current) return;
      setShowingResult(resultOnSeek);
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
          '--walkthrough-frame-height': lockedHeight === null ? undefined : `${lockedHeight}px`,
          '--walkthrough-panel-height': tallest === null ? undefined : `${tallest}px`,
        } as CSSProperties
      }
    >
      <div ref={frame} className="walkthrough-frame">
        <div className="walkthrough-chart">
          <div className="walkthrough-live" data-hidden={showStill ? '' : undefined}>
            {chart}
          </div>
          {showStill && still ? <Still still={still} eager={still.chapter === last} /> : null}
        </div>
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
