/**
 * The publish frame's live chart: mounted once into `host` through
 * `mountVisualization`, redrawn with `specFor(project, { width })` whenever the
 * width changes, and switched to dark with the page. OpenChart re-lays the
 * chart out at each width; nothing here moves or scales its marks.
 */
import { type RefObject, useEffect, useRef, useState } from 'react';
import {
  type MountedVisualization,
  mountVisualization,
  type StudioProject,
  specFor,
} from '../../../lib/studio-demo';
import { usePageDark } from '../../shared/page-theme';

/** What the frame shows: the live chart once it has drawn, the static fallback until then or after a failure. */
export type ChartState = 'waiting' | 'drawn' | 'failed';

/** Mounts `project` into `host` at `width`. Returns whether the live chart has drawn. */
export function useMountedChart(
  host: RefObject<HTMLElement | null>,
  project: StudioProject,
  width: number,
): ChartState {
  const dark = usePageDark();
  const [state, setState] = useState<ChartState>('waiting');
  const mounted = useRef<MountedVisualization | null>(null);
  // The first mount reads these; later changes reach the chart through update and setDarkMode.
  const initial = useRef({ width, dark });

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let logged = false;
    const chart = mountVisualization(element, specFor(project, { width: initial.current.width }), {
      darkMode: initial.current.dark ? 'force' : 'off',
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
    return () => {
      chart.destroy();
      mounted.current = null;
    };
  }, [host, project]);

  useEffect(() => {
    mounted.current?.update(specFor(project, { width }));
  }, [project, width]);

  useEffect(() => {
    mounted.current?.setDarkMode(dark ? 'force' : 'off');
  }, [dark]);

  return state;
}
