/**
 * The themes section's island: the same chart in three themes, one in focus at
 * a time. From 64rem the three stand side by side and the one in focus takes
 * most of the row; below that they stack and only the one in focus is open.
 * Each render is a build-time SVG passed in as a named slot (`slide0` to
 * `slide2`), holding its narrow and wide drawings; nothing here touches what
 * OpenChart drew, only the frames around it move.
 *
 * Focus moves to the next theme every `interval` milliseconds. The timing is
 * the progress line's CSS animation under the theme in focus, so whatever
 * holds that animation holds the carousel: the Pause button, a pointer over
 * the charts, keyboard focus on a theme's name, the section being off screen, and reduced
 * motion, which also leaves Pause out, as there is nothing to pause. The
 * server render is the first theme in focus, with every render visible.
 */
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { MOTION_OK_QUERY } from '../../../scripts/motion/reduced';
import { useMediaQuery } from '../../shared/use-media-query';
import './themes.css';

/** How many slots the carousel has (`slide0` to `slide2`); Themes.astro checks its themes against it. */
export const THEME_SLOT_COUNT = 3;

/** Thrown at build time when the section offers more or fewer themes than the carousel has slots. */
export class ThemeSlotCountError extends Error {
  constructor(themes: number) {
    super(
      `src/landing/themes.ts lists ${themes} themes, but ThemesCarousel has ${THEME_SLOT_COUNT} slots (slide0 to slide${THEME_SLOT_COUNT - 1}). Add or remove slots in ThemesCarousel.tsx and Themes.astro to match.`,
    );
    this.name = 'ThemeSlotCountError';
  }
}

/** One theme's name and the note beside it, such as its file name. */
export type ThemeLabel = { id: string; name: string; note: string };

type Props = {
  themes: readonly ThemeLabel[];
  /** The tallest wide render's height over its width, so the stage keeps one height as focus moves. */
  aspect: number;
  /** The tallest phone render's aspect, for the stacked stage. */
  narrowAspect?: number;
  /** Milliseconds each theme stays in focus. */
  interval?: number;
  slide0?: ReactNode;
  slide1?: ReactNode;
  slide2?: ReactNode;
};

/** How long each theme stays in focus before the carousel moves to the next, in milliseconds. */
const THEMES_INTERVAL = 3000;

/** True while at least half of `element` is on screen. */
function useOnScreen(element: RefObject<HTMLElement | null>): boolean {
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    const target = element.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      ([entry]) => setOnScreen(entry?.isIntersecting ?? false),
      { threshold: 0.5 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [element]);
  return onScreen;
}

/** The three theme frames and their playback control. */
export function ThemesCarousel({
  themes,
  aspect,
  narrowAspect = aspect,
  interval = THEMES_INTERVAL,
  slide0,
  slide1,
  slide2,
}: Props) {
  const slides = [slide0, slide1, slide2];
  const rootRef = useRef<HTMLDivElement>(null);
  const idBase = useId();
  const nameId = (themeId: string) => `${idBase}-${themeId}-name`;
  const [focus, setFocus] = useState(0);
  // Bumped on every focus change, so the progress line restarts even when focus lands where it was.
  const [round, setRound] = useState(0);
  const [paused, setPaused] = useState(false);
  const motion = useMediaQuery(MOTION_OK_QUERY, false);
  const onScreen = useOnScreen(rootRef);
  const cycling = motion && !paused && onScreen;

  const show = (index: number) => {
    setFocus(index);
    setRound((count) => count + 1);
  };
  const next = () => show((focus + 1) % themes.length);

  const style = {
    '--themes-interval': `${interval}ms`,
    '--themes-aspect': aspect,
    '--themes-narrow-aspect': narrowAspect,
  } as CSSProperties;

  return (
    <div
      ref={rootRef}
      className="themes-carousel"
      data-cycling={cycling ? '' : undefined}
      style={style}
    >
      <ul className="themes-stage" aria-label="The chart in three themes">
        {themes.map((theme, index) => {
          const focused = index === focus;
          return (
            <li key={theme.id} className="themes-slide" data-focused={focused ? '' : undefined}>
              <figure className="themes-render" aria-labelledby={nameId(theme.id)} data-motion-part>
                <div className="themes-chart-frame">
                  <div className="themes-chart">{slides[index]}</div>
                </div>
                <figcaption className="themes-caption">
                  <span className="themes-progress" aria-hidden="true">
                    {focused ? (
                      <span key={round} className="themes-progress-fill" onAnimationEnd={next} />
                    ) : null}
                  </span>
                  <button
                    type="button"
                    id={nameId(theme.id)}
                    className="themes-name"
                    aria-pressed={focused}
                    onClick={() => show(index)}
                  >
                    {theme.name}
                  </button>
                  <span className="themes-note">{theme.note}</span>
                </figcaption>
              </figure>
            </li>
          );
        })}
      </ul>
      {motion ? (
        <div className="themes-controls">
          <button
            type="button"
            className="btn btn-sm themes-pause"
            aria-label={paused ? 'Play the themes' : 'Pause the themes'}
            onClick={() => setPaused((was) => !was)}
          >
            {paused ? 'Play' : 'Pause'}
          </button>
        </div>
      ) : (
        <div className="themes-controls themes-controls-shell" aria-hidden="true" inert>
          <button type="button" className="btn btn-sm themes-pause" tabIndex={-1} disabled>
            Pause
          </button>
        </div>
      )}
    </div>
  );
}
