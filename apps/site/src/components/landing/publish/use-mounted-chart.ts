/**
 * The publish frame's live chart: mounted through `mountVisualization` once
 * the frame's reveal entrance has ended (so OpenChart's own entrance plays
 * where the reader sees it), redrawn with `specFor(project, { width })` when
 * the width changes, and switched to dark with the page. OpenChart re-lays the
 * chart out at each width; nothing here moves or scales its marks.
 */
import { type RefObject, useEffect, useRef, useState } from 'react';
import {
  type MountedVisualization,
  mountVisualization,
  type StudioProject,
  specFor,
} from '../../../lib/studio-demo';
import { whenEntranceEnded } from '../../shared/demo-pointer';
import { usePageDark } from '../../shared/page-theme';

/** What the frame shows: the live chart once it has drawn, the static fallback until then or after a failure. */
export type ChartState = 'waiting' | 'drawn' | 'failed';

const darkMode = (dark: boolean) => (dark ? 'force' : 'off');

/** Mounts `project` into `host` at `width` once `host`'s entrance has ended. Returns whether it has drawn. */
export function useMountedChart(
  host: RefObject<HTMLElement | null>,
  project: StudioProject,
  width: number,
): ChartState {
  const dark = usePageDark();
  const [state, setState] = useState<ChartState>('waiting');
  const mounted = useRef<MountedVisualization | null>(null);
  // What the chart is drawn with: read when it mounts, compared so a change redraws only once.
  const wanted = useRef({ width, dark });
  wanted.current = { width, dark };
  const drawn = useRef({ width, dark });

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const waiting = new AbortController();
    let chart: MountedVisualization | null = null;
    let logged = false;
    whenEntranceEnded(element, waiting.signal).then(() => {
      if (waiting.signal.aborted) return;
      drawn.current = { ...wanted.current };
      chart = mountVisualization(element, specFor(project, { width: drawn.current.width }), {
        darkMode: darkMode(drawn.current.dark),
        interaction: 'read',
        reader: false,
        onDrawn: () => setState('drawn'),
        onError: (message) => {
          if (message === null) return;
          if (!logged) console.error(`The publish chart did not draw: ${message}`);
          logged = true;
          setState('failed');
        },
      });
      mounted.current = chart;
    });
    return () => {
      waiting.abort();
      chart?.destroy();
      mounted.current = null;
    };
  }, [host, project]);

  useEffect(() => {
    const chart = mounted.current;
    if (!chart || drawn.current.width === width) return;
    drawn.current.width = width;
    chart.update(specFor(project, { width }));
  }, [project, width]);

  useEffect(() => {
    const chart = mounted.current;
    if (!chart || drawn.current.dark === dark) return;
    drawn.current.dark = dark;
    chart.setDarkMode(darkMode(dark));
  }, [dark]);

  return state;
}
