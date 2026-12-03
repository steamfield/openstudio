/**
 * A landing demo's live chart: mounted through `mountVisualization` once the
 * frame's entrance has finished (so OpenChart's own entrance plays where the
 * reader sees it), then updated in place with each new spec, so every change
 * animates with OpenChart's own transition. Nothing here moves, fades or
 * overlays what OpenChart draws. The refine, annotate and tables islands use it.
 */
import type { EditTransaction, ElementRef } from '@opendata-ai/openchart-core';
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  type MountedVisualization,
  type MountOptions,
  mountVisualization,
  type SupportedSpec,
} from '../../../lib/studio-demo';
import { whenEntranceEnded } from '../../shared/demo-pointer/stage';
import { usePageDark } from '../../shared/page-theme';
// OpenChart's own stylesheet: its entrances, the table's layout and controls, the drag affordances.
import '@opendata-ai/openchart-core/styles.css';

/** Whether the live chart has drawn: until then, and after a failure, the island shows its still. */
export type ChartState = 'waiting' | 'drawn' | 'failed';

/** How the island's chart behaves and whom it tells. Callbacks may change every render. */
export type DemoChartOptions = {
  interaction: MountOptions['interaction'];
  /** Names the chart in a logged draw failure, such as "The refine chart". */
  label: string;
  /** The part drawn as selected when the chart mounts. */
  selectedElement?: ElementRef | null;
  onSelect?: (element: ElementRef) => void;
  onDeselect?: (element: ElementRef | null) => void;
  onEdit?: (transaction: EditTransaction) => void;
};

/** What the island reads from its chart. */
export type DemoChart = {
  state: ChartState;
  /** The mounted chart, or null before the entrance ends and after unmount. */
  chart: RefObject<MountedVisualization | null>;
  /** Counts draws, so parts measured over the chart re-measure after each one. */
  draws: number;
  /**
   * The drawn chart's height. OpenChart can draw taller than its host (on a
   * phone it adds room for wrapped chrome), so the island reserves this much
   * for the chart rather than letting it run under what follows.
   */
  drawnHeight: number;
  /**
   * Resolves once the chart has mounted and drawn the latest spec it was
   * given, then one frame later, so React has committed what the draw changed.
   * A demo's `settle` step awaits it.
   */
  whenDrawn: () => Promise<void>;
};

/** The accent token, for the selection OpenChart draws (mount reads no site CSS). */
function accentOf(element: HTMLElement): string | undefined {
  return getComputedStyle(element).getPropertyValue('--color-accent').trim() || undefined;
}

/** Resolves on the next animation frame. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/** Mounts `spec` into `host` after the entrance, and keeps it drawn at the latest spec. */
export function useDemoChart(
  host: RefObject<HTMLElement | null>,
  spec: SupportedSpec,
  options: DemoChartOptions,
): DemoChart {
  const dark = usePageDark();
  const [state, setState] = useState<ChartState>('waiting');
  const [draws, setDraws] = useState(0);
  const [drawnHeight, setDrawnHeight] = useState(0);
  const chart = useRef<MountedVisualization | null>(null);
  // True from mount, and from each update, until OpenChart reports the draw.
  const drawing = useRef({ pending: true, waiters: [] as (() => void)[] });
  const latest = useRef({ spec, options, dark });
  useLayoutEffect(() => {
    latest.current = { spec, options, dark };
  });

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const waiting = new AbortController();
    let mounted: MountedVisualization | null = null;
    let logged = false;
    const settled = () => {
      const { waiters } = drawing.current;
      drawing.current = { pending: false, waiters: [] };
      for (const resolve of waiters) resolve();
    };
    void whenEntranceEnded(element, waiting.signal).then(() => {
      if (waiting.signal.aborted) return;
      const first = latest.current;
      mounted = mountVisualization(element, first.spec, {
        darkMode: first.dark ? 'force' : 'off',
        interaction: first.options.interaction,
        reader: false,
        selectionColor: accentOf(element),
        selectedElement: first.options.selectedElement ?? null,
        onSelect: (selected) => latest.current.options.onSelect?.(selected),
        onDeselect: (deselected) => latest.current.options.onDeselect?.(deselected),
        onEdit: (transaction) => latest.current.options.onEdit?.(transaction),
        onDrawn: () => {
          setState('drawn');
          setDraws((count) => count + 1);
          setDrawnHeight(element.querySelector('svg')?.getBoundingClientRect().height ?? 0);
          settled();
        },
        onError: (message) => {
          if (message === null) return;
          if (!logged) console.error(`${latest.current.options.label} did not draw: ${message}`);
          logged = true;
          setState('failed');
          // A failed draw ends the wait too; the still stays and the demo carries on.
          settled();
        },
      });
      chart.current = mounted;
    });
    return () => {
      waiting.abort();
      mounted?.destroy();
      chart.current = null;
    };
  }, [host]);

  useEffect(() => {
    const mounted = chart.current;
    if (!mounted) return;
    drawing.current.pending = true;
    mounted.update(spec);
  }, [spec]);

  useEffect(() => {
    chart.current?.setDarkMode(dark ? 'force' : 'off');
  }, [dark]);

  const whenDrawn = async () => {
    if (drawing.current.pending) {
      await new Promise<void>((resolve) => drawing.current.waiters.push(resolve));
    }
    await nextFrame();
  };

  return { state, chart, draws, drawnHeight, whenDrawn };
}
