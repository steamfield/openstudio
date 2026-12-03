/**
 * A landing island's live chart: mounted through `mountVisualization` once the
 * entrance around the island has finished, so OpenChart's own entrance plays
 * where the reader can see it, then updated in place with each new spec so
 * OpenChart's transition plays. Nothing here moves, fades or overlays the
 * chart. A null spec removes the chart; the next spec mounts it fresh.
 *
 * `settle` is the island's handler for the pointer player's `settle()` step:
 * it resolves once the last spec handed over has drawn.
 */
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  type MountedVisualization,
  mountVisualization,
  type SupportedSpec,
} from '../../../lib/studio-demo';
import { whenEntranceEnded } from '../../shared/demo-pointer/stage';
import { usePageDark } from '../../shared/page-theme';

/** Whether the live chart has drawn the current spec, is still to, or failed to draw. */
export type LiveChartState = 'waiting' | 'drawn' | 'failed';

/** What an island reads from its live chart. */
export type LiveChart = {
  state: LiveChartState;
  /**
   * The drawn figure's height in CSS pixels, or null before a draw. A chart
   * whose chrome grows (`chromeLayout: 'grow'`) draws taller than its host, so
   * the island reserves this much room around the host.
   */
  height: number | null;
  /** Resolves once the chart has drawn the latest spec, or at once when there is nothing to wait for. */
  settle: () => Promise<void>;
};

/** True once the reveal entrance around `host` has finished; at once when there is none. */
function useEntranceEnded(host: RefObject<HTMLElement | null>): boolean {
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const watching = new AbortController();
    whenEntranceEnded(element, watching.signal).then(() => {
      if (!watching.signal.aborted) setEnded(true);
    });
    return () => watching.abort();
  }, [host]);
  return ended;
}

/**
 * Draws `spec` into `host`, or nothing while it is null.
 *
 * @param host The element OpenChart draws into.
 * @param spec The spec from `specFor`; keep its identity until the project changes.
 * @param label Names the island in a logged draw failure, such as "hero desk".
 */
export function useLiveChart(
  host: RefObject<HTMLElement | null>,
  spec: SupportedSpec | null,
  label: string,
): LiveChart {
  const ready = useEntranceEnded(host);
  const dark = usePageDark();
  const [state, setState] = useState<LiveChartState>('waiting');
  const [height, setHeight] = useState<number | null>(null);
  const mounted = useRef<MountedVisualization | null>(null);
  const drawing = useRef(false);
  const waiters = useRef<(() => void)[]>([]);
  const darkRef = useRef(dark);
  darkRef.current = dark;

  /** Lets every waiting `settle` go: the chart drew, failed or was removed. */
  const release = useCallback(() => {
    drawing.current = false;
    for (const resolve of waiters.current.splice(0)) resolve();
  }, []);

  useEffect(() => {
    const element = host.current;
    if (!ready || !element) return;
    if (spec === null) {
      mounted.current?.destroy();
      mounted.current = null;
      release();
      setHeight(null);
      setState('waiting');
      return;
    }
    drawing.current = true;
    if (mounted.current) {
      mounted.current.update(spec);
      return;
    }
    let logged = false;
    mounted.current = mountVisualization(element, spec, {
      darkMode: darkRef.current ? 'force' : 'off',
      interaction: 'read',
      reader: false,
      onDrawn: (drawn) => {
        release();
        setHeight(drawn.height);
        setState('drawn');
      },
      onError: (message) => {
        if (message === null) return;
        if (!logged) console.error(`The ${label} chart did not draw: ${message}`);
        logged = true;
        release();
        setState('failed');
      },
    });
  }, [host, ready, spec, label, release]);

  useEffect(
    () => () => {
      mounted.current?.destroy();
      mounted.current = null;
    },
    [],
  );

  useEffect(() => {
    mounted.current?.setDarkMode(dark ? 'force' : 'off');
  }, [dark]);

  const settle = useCallback(async () => {
    // The click that changed the project commits its redraw on React's schedule; give it a frame.
    await new Promise(requestAnimationFrame);
    if (!drawing.current) return;
    await new Promise<void>((resolve) => waiters.current.push(resolve));
  }, []);

  return { state, height, settle };
}
